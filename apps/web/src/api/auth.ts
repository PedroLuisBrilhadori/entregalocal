import { useEffect, useSyncExternalStore } from 'react';

// ---------------------------------------------------------------------------
// Session — authentication via SSO/Authentik (OIDC), no frontend password:
//   GET  {API_URL}/auth/sso/login     → 302 to Authentik
//   GET  {API_URL}/auth/sso/callback  → backend exchanges code, creates store +
//                                       user on 1st login, issues JWT and
//                                       redirects to {WEB_URL}/auth-callback?token=<jwt>
//                                       (error: /auth-callback?error=<message>)
//   GET  /auth/me (Bearer)            → { token, user, company }
//
// Purpose-built self-contained module: client.ts imports getters
// `currentToken`/`activeCompany` from here; if this file imported `request` from
// client, we'd have a module cycle. The HTTP helper is small and lives here.
// ---------------------------------------------------------------------------

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Company {
  id: string;
  name: string;
  slug: string;
}

/** `{ user, company }` — persisted in `el_me`. */
export interface SessionMe {
  user: User;
  company: Company;
}

const KEY_TOKEN = 'el_token';
const KEY_ME = 'el_me';

// Same formula as client.ts (intentionally duplicated — see note at top).
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Start of SSO flow — full browser redirect (not fetch): backend responds
 *  302 to Authentik. */
export const SSO_LOGIN_URL = `${API_URL}/auth/sso/login`;

/** API error with HTTP status (`0` = network/API offline) — allows distinguishing,
 *  for example, 401 (invalid session) from offline API. `message` arrives clean,
 *  without path prefix, because it goes straight to the login/callback card. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Session store: memory snapshot + localStorage mirror. The snapshot
// is a stable reference between notifications (changes only on save/logout),
// making use with useSyncExternalStore safe.
// ---------------------------------------------------------------------------

interface Session extends SessionMe {
  token: string;
}

function readMe(): SessionMe | null {
  try {
    const raw = localStorage.getItem(KEY_ME);
    if (!raw) return null;
    const me = JSON.parse(raw) as SessionMe;
    return me.user && me.company ? me : null;
  } catch {
    return null; // Corrupted JSON → session invalid
  }
}

let currentSession: Session | null = (() => {
  const token = localStorage.getItem(KEY_TOKEN);
  const me = readMe();
  // token without me = half session: stays null here (demo mode) and is
  // validated with GET /auth/me on app load (useValidateSessionOnLoad).
  return token && me ? { token, ...me } : null;
})();

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function snapshot(): Session | null {
  return currentSession;
}

/** Persists session (SSO token validated by me() in callback, or me()
 *  confirmed on app load). */
export function saveSession(token: string, me: SessionMe): void {
  localStorage.setItem(KEY_TOKEN, token);
  localStorage.setItem(KEY_ME, JSON.stringify({ user: me.user, company: me.company }));
  currentSession = { token, user: me.user, company: me.company };
  notify();
}

/** Clears session (storage + memory) and returns to demo mode. */
export function logout(): void {
  localStorage.removeItem(KEY_TOKEN);
  localStorage.removeItem(KEY_ME);
  currentSession = null;
  notify();
}

/** Session token, read at call time (client.ts injects in header). */
export function currentToken(): string | null {
  return currentSession?.token ?? null;
}

/** ID of logged-in session company, or null in demo mode (client completes
 *  with DEMO_COMPANY_ID). Queried at call time, never at module load —
 *  session can change at any time during tab lifetime. */
export function activeCompany(): string | null {
  return currentSession?.company.id ?? null;
}

export interface SessionHook {
  user: User | null;
  company: Company | null;
  token: string | null;
  loggedIn: boolean;
  logout: () => void;
}

/** Reactive session: components using this hook re-render on login/logout
 *  (and queryKeys depending on company update together). */
export function useSession(): SessionHook {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  return {
    user: s?.user ?? null,
    company: s?.company ?? null,
    token: s?.token ?? null,
    loggedIn: s !== null,
    logout,
  };
}

// ---------------------------------------------------------------------------
// HTTP — same conventions as client.ts (network error becomes friendly message,
// API body `message` wins), but error is ApiError with status.
// ---------------------------------------------------------------------------

async function requestAuth<T>(
  path: string,
  init?: RequestInit,
  tokenOverride?: string,
): Promise<T> {
  let res: Response;
  const token = tokenOverride ?? currentToken();
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    throw new ApiError(
      `API unavailable (${API_URL}) — check if apps/api is running`,
      0,
    );
  }

  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { message?: unknown };
      if (typeof body.message === 'string') detail = body.message;
    } catch {
      // Non-JSON body — keep status as detail
    }
    throw new ApiError(detail, res.status);
  }

  return (await res.json()) as T;
}

/** GET /auth/me — validates token and returns `{ token, user, company }`. With
 *  `tokenOverride`, validates a token that just arrived (SSO callback, not
 *  yet saved in session); without argument, uses session token. */
export function me(tokenOverride?: string): Promise<(SessionMe & { token: string }) | null> {
  return requestAuth<(SessionMe & { token: string }) | null>('/auth/me', undefined, tokenOverride);
}

/**
 * Validation on app load: `el_token` exists without `el_me` (half session)
 * → confirms with GET /auth/me. 401 → clears storage silently and continues
 * in demo mode. API offline → keeps token (retries on next load; meanwhile,
 * demo mode).
 */
export function useValidateSessionOnLoad(): void {
  useEffect(() => {
    const token = localStorage.getItem(KEY_TOKEN);
    if (!token || currentSession !== null) return;

    let alive = true;
    me()
      .then((res) => {
        if (alive && res) saveSession(token, res);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          localStorage.removeItem(KEY_TOKEN);
          localStorage.removeItem(KEY_ME);
        }
      });
    return () => {
      alive = false;
    };
  }, []);
}
