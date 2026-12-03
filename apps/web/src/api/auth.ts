import { useEffect, useSyncExternalStore } from 'react';

// ---------------------------------------------------------------------------
// Session — authentication via SSO/Authentik (OIDC), no frontend password:
//   GET  {API_URL}/auth/sso/login     → 302 to Authentik
//   GET  {API_URL}/auth/sso/callback  → backend exchanges code, creates store +
//                                       user on 1st login, issues JWT and
//                                       redirects to {WEB_URL}/auth-callback?token=<jwt>
//                                       (error: /auth-callback?erro=<message>)
//   GET  /auth/me (Bearer)            → { usuario, empresa }
//
// Purpose-built self-contained module: client.ts imports getters
// `tokenAtual`/`empresaAtiva` from here; if this file imported `request` from
// client, we'd have a module cycle. The HTTP helper is small and lives here.
// ---------------------------------------------------------------------------

export interface Usuario {
  id: string;
  nome: string;
  email: string;
}

export interface Empresa {
  id: string;
  nome: string;
  slug: string;
}

/** `{ usuario, empresa }` — persisted in `el_me`. */
export interface SessaoMe {
  usuario: Usuario;
  empresa: Empresa;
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

interface Sessao extends SessaoMe {
  token: string;
}

function lerMe(): SessaoMe | null {
  try {
    const bruto = localStorage.getItem(KEY_ME);
    if (!bruto) return null;
    const me = JSON.parse(bruto) as SessaoMe;
    return me.usuario && me.empresa ? me : null;
  } catch {
    return null; // Corrupted JSON → session invalid
  }
}

let sessaoAtual: Sessao | null = (() => {
  const token = localStorage.getItem(KEY_TOKEN);
  const me = lerMe();
  // token without me = half session: stays null here (demo mode) and is
  // validated with GET /auth/me on app load (useValidarSessaoNaCarga).
  return token && me ? { token, ...me } : null;
})();

const ouvintes = new Set<() => void>();

function notificar(): void {
  for (const o of ouvintes) o();
}

function inscrever(onChange: () => void): () => void {
  ouvintes.add(onChange);
  return () => {
    ouvintes.delete(onChange);
  };
}

function snapshot(): Sessao | null {
  return sessaoAtual;
}

/** Persists session (SSO token validated by me() in callback, or me()
 *  confirmed on app load). */
export function salvarSessao(token: string, me: SessaoMe): void {
  localStorage.setItem(KEY_TOKEN, token);
  localStorage.setItem(KEY_ME, JSON.stringify(me));
  sessaoAtual = { token, ...me };
  notificar();
}

/** Clears session (storage + memory) and returns to demo mode. */
export function sair(): void {
  localStorage.removeItem(KEY_TOKEN);
  localStorage.removeItem(KEY_ME);
  sessaoAtual = null;
  notificar();
}

/** Session token, read at call time (client.ts injects in header). */
export function tokenAtual(): string | null {
  return sessaoAtual?.token ?? null;
}

/** ID of logged-in session company, or null in demo mode (client completes
 *  with EMPRESA_DEMO_ID). Queried at call time, never at module load —
 *  session can change at any time during tab lifetime. */
export function empresaAtiva(): string | null {
  return sessaoAtual?.empresa.id ?? null;
}

export interface SessaoHook {
  usuario: Usuario | null;
  empresa: Empresa | null;
  token: string | null;
  logado: boolean;
  sair: () => void;
}

/** Reactive session: components using this hook re-render on login/logout
 *  (and queryKeys depending on company update together). */
export function useSessao(): SessaoHook {
  const s = useSyncExternalStore(inscrever, snapshot, snapshot);
  return {
    usuario: s?.usuario ?? null,
    empresa: s?.empresa ?? null,
    token: s?.token ?? null,
    logado: s !== null,
    sair,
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
  const token = tokenOverride ?? tokenAtual();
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
    let detalhe = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { message?: unknown };
      if (typeof body.message === 'string') detalhe = body.message;
    } catch {
      // Non-JSON body — keep status as detail
    }
    throw new ApiError(detalhe, res.status);
  }

  return (await res.json()) as T;
}

/** GET /auth/me — validates token and returns `{ usuario, empresa }`. With
 *  `tokenOverride`, validates a token that just arrived (SSO callback, not
 *  yet saved in session); without argument, uses session token. */
export function me(tokenOverride?: string): Promise<SessaoMe> {
  return requestAuth<SessaoMe>('/auth/me', undefined, tokenOverride);
}

/**
 * Validation on app load: `el_token` exists without `el_me` (half session)
 * → confirms with GET /auth/me. 401 → clears storage silently and continues
 * in demo mode. API offline → keeps token (retries on next load; meanwhile,
 * demo mode).
 */
export function useValidarSessaoNaCarga(): void {
  useEffect(() => {
    const token = localStorage.getItem(KEY_TOKEN);
    if (!token || sessaoAtual !== null) return;

    let vivo = true;
    me()
      .then((res) => {
        if (vivo) salvarSessao(token, res);
      })
      .catch((erro: unknown) => {
        if (erro instanceof ApiError && erro.status === 401) {
          localStorage.removeItem(KEY_TOKEN);
          localStorage.removeItem(KEY_ME);
        }
      });
    return () => {
      vivo = false;
    };
  }, []);
}
