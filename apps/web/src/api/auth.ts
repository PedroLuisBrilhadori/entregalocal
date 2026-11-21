import { useEffect, useSyncExternalStore } from 'react';

// ---------------------------------------------------------------------------
// Sessão — autenticação via SSO/Authentik (OIDC), sem senha no front:
//   GET  {API_URL}/auth/sso/login     → 302 para o Authentik
//   GET  {API_URL}/auth/sso/callback  → backend troca o code, cria loja+
//                                       usuário no 1º login, emite JWT e
//                                       redireciona p/ {WEB_URL}/auth-callback?token=<jwt>
//                                       (erro: /auth-callback?erro=<mensagem>)
//   GET  /auth/me (Bearer)            → { usuario, empresa }
//
// Módulo autocontido de propósito: client.ts importa daqui os getters
// `tokenAtual`/`empresaAtiva`; se este arquivo importasse o `request` do
// client, teríamos um ciclo de módulos. O helper de HTTP é pequeno e vive aqui.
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

/** `{ usuario, empresa }` — o que fica persistido em `el_me`. */
export interface SessaoMe {
  usuario: Usuario;
  empresa: Empresa;
}

const KEY_TOKEN = 'el_token';
const KEY_ME = 'el_me';

// Mesma fórmula do client.ts (duplicada aqui de propósito — ver nota no topo).
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Início do fluxo SSO — redirect completo do navegador (não fetch): o
 *  backend responde 302 para o Authentik. */
export const SSO_LOGIN_URL = `${API_URL}/auth/sso/login`;

/** Erro da API com status HTTP (`0` = rede/API offline) — permite distinguir,
 *  por exemplo, 401 (sessão inválida) de API fora do ar. `message` já vem
 *  limpa, sem prefixo de path, porque vai direto pro card de login/callback. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Store da sessão: snapshot em memória + espelho no localStorage. O snapshot
// é referência estável entre notificações (troca só em salvar/sair), o que
// torna o uso com useSyncExternalStore seguro.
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
    return null; // JSON corrompido → sessão não vale
  }
}

let sessaoAtual: Sessao | null = (() => {
  const token = localStorage.getItem(KEY_TOKEN);
  const me = lerMe();
  // token sem me = sessão pela metade: fica null aqui (modo demo) e é
  // validada com GET /auth/me na carga do app (useValidarSessaoNaCarga).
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

/** Persiste a sessão (token do SSO validado por me() na callback, ou me()
 *  confirmado na carga do app). */
export function salvarSessao(token: string, me: SessaoMe): void {
  localStorage.setItem(KEY_TOKEN, token);
  localStorage.setItem(KEY_ME, JSON.stringify(me));
  sessaoAtual = { token, ...me };
  notificar();
}

/** Limpa a sessão (storage + memória) e volta ao modo demonstração. */
export function sair(): void {
  localStorage.removeItem(KEY_TOKEN);
  localStorage.removeItem(KEY_ME);
  sessaoAtual = null;
  notificar();
}

/** Token da sessão, lido na hora da chamada (client.ts injeta no header). */
export function tokenAtual(): string | null {
  return sessaoAtual?.token ?? null;
}

/** id da empresa da sessão logada, ou null no modo demonstração (o client
 *  completa com EMPRESA_DEMO_ID). Consultado na hora da chamada, nunca em
 *  carga de módulo — a sessão pode mudar a qualquer momento na vida da aba. */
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

/** Sessão reativa: componentes que usam este hook re-renderizam ao
 *  entrar/sair (e as queryKeys que dependem da empresa se atualizam juntas). */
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
// HTTP — mesmas convenções do client.ts (erro de rede vira mensagem amigável,
// `message` do corpo da API vence), mas o erro é ApiError com status.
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
      `API indisponível (${API_URL}) — verifique se apps/api está no ar`,
      0,
    );
  }

  if (!res.ok) {
    let detalhe = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { message?: unknown };
      if (typeof body.message === 'string') detalhe = body.message;
    } catch {
      // corpo não-JSON — mantém o status como detalhe
    }
    throw new ApiError(detalhe, res.status);
  }

  return (await res.json()) as T;
}

/** GET /auth/me — valida o token e devolve `{ usuario, empresa }`. Com
 *  `tokenOverride` valida um token que acabou de chegar (callback do SSO,
 *  ainda não salvo na sessão); sem argumento, usa o token da sessão. */
export function me(tokenOverride?: string): Promise<SessaoMe> {
  return requestAuth<SessaoMe>('/auth/me', undefined, tokenOverride);
}

/**
 * Validação na carga do app: existe `el_token` sem `el_me` (sessão pela
 * metade) → confirma com GET /auth/me. 401 → limpa o storage silenciosamente
 * e segue em modo demo. API offline → mantém o token (tenta de novo no
 * próximo load; enquanto isso, modo demo).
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
