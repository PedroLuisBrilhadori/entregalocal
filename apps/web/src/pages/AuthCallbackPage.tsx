import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { IconLogo } from '../components/icons';
import { me, saveSession } from '../api/auth';

/**
 * End of SSO flow: backend redirects here with `?token=<jwt>` (success)
 * or `?error=<message>`. With token: validates with GET /auth/me (token not yet
 * saved — hence `me(token)` sends it in header), saves session,
 * clears URL query and goes to dashboard. Any issue becomes error card
 * with "try again" back to /login.
 */
export function AuthCallbackPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();

  const token = params.get('token');
  const errorParam = params.get('error');

  // Without token it directly enters error state (callback without ?error, direct
  // visit to URL) — effect below only runs happy path.
  const [error, setError] = useState<string | null>(
    token ? null : (errorParam ?? 'Session not provided upon login return.'),
  );

  useEffect(() => {
    if (!token) return;
    let alive = true;
    me(token)
      .then((res) => {
        if (!alive) return;
        if (!res) {
          setError('Could not confirm login.');
          return;
        }
        saveSession(token, res);
        queryClient.clear(); // demo mode cache is not valid for new session
        navigate('/', { replace: true }); // replace: token leaves history
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : 'Could not confirm login.');
      });
    return () => {
      alive = false;
    };
  }, [token, navigate, queryClient]);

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
          {error ? (
            <>
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
                {error}
              </p>
              <button
                type="button"
                onClick={() => navigate('/login', { replace: true })}
                className="mt-4 w-full rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
              >
                Try again
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 py-6">
              <span className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-teal-600" />
              <p className="text-sm text-slate-500">Confirming your login…</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
