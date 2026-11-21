import { Link } from 'react-router';
import { IconLogo } from '../components/icons';
import { SSO_LOGIN_URL } from '../api/auth';

/**
 * Login real via SSO/Authentik (OIDC): o botão faz um REDIRECT completo para
 * `GET /auth/sso/login` (o backend responde 302 para o Authentik). O fluxo
 * volta em `/auth-callback?token=<jwt>`. Sessão não é obrigatória: o link
 * "demonstração" entra no dashboard com a empresa demo.
 */
export function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3">
          <IconLogo className="h-11 w-11" />
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-white">
              entrega<span className="text-teal-400">local</span>
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Plataforma de entregas locais · piloto Cravinhos/SP
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <button
            type="button"
            onClick={() => {
              window.location.href = SSO_LOGIN_URL;
            }}
            className="w-full rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
          >
            Entrar com SSO
          </button>
          <p className="mt-3 text-center text-xs text-slate-400">
            Acesso para lojas parceiras — no primeiro login a loja é criada
            automaticamente.
          </p>

          <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            ou
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <Link
            to="/"
            className="block w-full text-center text-sm font-medium text-slate-500 transition-colors hover:text-teal-600"
          >
            só quero ver a demonstração →
          </Link>
        </div>
      </div>
    </div>
  );
}
