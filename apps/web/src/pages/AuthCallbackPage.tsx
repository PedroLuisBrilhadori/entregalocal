import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { IconLogo } from '../components/icons';
import { me, salvarSessao } from '../api/auth';

/**
 * Fim do fluxo SSO: o backend redireciona para cá com `?token=<jwt>` (sucesso)
 * ou `?erro=<mensagem>`. Com token: valida com GET /auth/me (o token ainda não
 * está salvo — por isso `me(token)` envia ele no header), salva a sessão,
 * limpa a query da URL e vai pro dashboard. Qualquer problema vira o card de
 * erro com "tentar de novo" de volta pro /login.
 */
export function AuthCallbackPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();

  const token = params.get('token');
  const erroParam = params.get('erro');

  // Sem token já entra direto no estado de erro (callback sem ?erro, visita
  // direta à URL) — o efeito abaixo só rota o caminho feliz.
  const [erro, setErro] = useState<string | null>(
    token ? null : (erroParam ?? 'Sessão não informada na volta do login.'),
  );

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    me(token)
      .then((res) => {
        if (!vivo) return;
        salvarSessao(token, res);
        queryClient.clear(); // cache do modo demo não vale pra sessão nova
        navigate('/', { replace: true }); // replace: token sai do histórico
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        setErro(err instanceof Error ? err.message : 'Não foi possível confirmar o login.');
      });
    return () => {
      vivo = false;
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
              Plataforma de entregas locais · piloto Cravinhos/SP
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-xl">
          {erro ? (
            <>
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
                {erro}
              </p>
              <button
                type="button"
                onClick={() => navigate('/login', { replace: true })}
                className="mt-4 w-full rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
              >
                Tentar de novo
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 py-6">
              <span className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-teal-600" />
              <p className="text-sm text-slate-500">Confirmando seu login…</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
