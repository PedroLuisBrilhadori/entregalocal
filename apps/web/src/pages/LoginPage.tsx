import { Link } from 'react-router';
import { IconLogo } from '../components/icons';
import { SSO_LOGIN_URL } from '../api/auth';

/**
 * Real login via SSO/Authentik (OIDC): button does a full REDIRECT to
 * `GET /auth/sso/login` (backend responds 302 to Authentik). The flow
 * returns at `/auth-callback?token=<jwt>`. Session is optional: the
 * "demonstration" link enters the dashboard with the demo company.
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
              Local delivery platform · Cravinhos/SP pilot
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
            Sign in with SSO
          </button>
          <p className="mt-3 text-center text-xs text-slate-400">
            Access for partner stores — on first login the store is created
            automatically.
          </p>

          <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            or
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <Link
            to="/"
            className="block w-full text-center text-sm font-medium text-slate-500 transition-colors hover:text-teal-600"
          >
            I just want to view the demo →
          </Link>
        </div>
      </div>
    </div>
  );
}
