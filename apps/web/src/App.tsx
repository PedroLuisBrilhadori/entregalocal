import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { useValidarSessaoNaCarga } from './api/auth';
import { useLayoutMotorista } from './hooks/useModo';
import { AuthCallbackPage } from './pages/AuthCallbackPage';
import { DashboardPage } from './pages/DashboardPage';
import { EntregadoresPage } from './pages/EntregadoresPage';
import { LoginPage } from './pages/LoginPage';
import { MeuDiaPage } from './pages/MeuDiaPage';
import { PedidosPage } from './pages/PedidosPage';

/**
 * Um badge com status inesperado derrubou o app inteiro uma vez (tela
 * preta em /rotas). Boundary defensivo: degrade com mensagem, não com
 * página morta.
 */
class ErrorBoundary extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };

  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }

  componentDidCatch(_: Error, info: ErrorInfo) {
    console.error('Erro não tratado na UI:', info.componentStack);
  }

  render() {
    if (this.state.erro) {
      return (
        <div className="flex h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6 text-center">
          <p className="text-lg font-semibold text-slate-900">Algo deu errado nesta tela</p>
          <p className="max-w-md text-sm text-slate-500">
            A página encontrou um erro inesperado. Os dados não foram perdidos —
            recarregue para continuar.
          </p>
          <button
            type="button"
            onClick={() => location.reload()}
            className="mt-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
          >
            Recarregar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// MapLibre é pesado (~1MB) — só carrega quem abre /rotas.
const RotasPage = lazy(() =>
  import('./pages/RotasPage').then((m) => ({ default: m.RotasPage })),
);

// Página pública do cliente final (link de WhatsApp) — carrega MapLibre
// também; lazy pra não pesar o bundle inicial do dashboard.
const AcompanharPage = lazy(() =>
  import('./pages/AcompanharPage').then((m) => ({ default: m.AcompanharPage })),
);

/** Rota index: mesma URL, dois produtos — conta 'motorista' abre "Meu dia"
 *  (captura por foto + rota própria), conta 'loja' abre o dashboard de
 *  gestão. Modo indefinido (demo/offline) = loja, que é o que sempre existiu. */
function InicioPage() {
  return useLayoutMotorista() ? <MeuDiaPage /> : <DashboardPage />;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false, // cai rápido no fallback mock (piloto roda sem API às vezes)
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

export default function App() {
  // token sem me na carga (sessão pela metade) → valida com GET /auth/me;
  // 401 limpa o storage silenciosamente e segue em modo demo.
  useValidarSessaoNaCarga();

  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <BrowserRouter>
          <Routes>
          <Route path="/login" element={<LoginPage />} />

          {/* Fim do fluxo SSO — o backend da API redireciona para cá com
              ?token=<jwt> (ou ?erro=). Fora do Layout: tela standalone. */}
          <Route path="/auth-callback" element={<AuthCallbackPage />} />

          {/* Acompanhamento público do cliente final — FORA do Layout do
              dashboard: sem sidebar/topbar/login, página standalone
              mobile-first (quem abre está no celular, vindo de um link). */}
          <Route
            path="/acompanhar/:pedidoId"
            element={
              <Suspense
                fallback={
                  <div className="flex h-screen items-center justify-center text-sm text-slate-400">
                    Carregando…
                  </div>
                }
              >
                <AcompanharPage />
              </Suspense>
            }
          />

          <Route element={<Layout />}>
            <Route index element={<InicioPage />} />
            <Route path="pedidos" element={<PedidosPage />} />
            <Route
              path="rotas"
              element={
                <Suspense
                  fallback={
                    <div className="flex h-64 items-center justify-center text-sm text-slate-400">
                      Carregando mapa…
                    </div>
                  }
                >
                  <RotasPage />
                </Suspense>
              }
            />
            <Route path="entregadores" element={<EntregadoresPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ErrorBoundary>
    </QueryClientProvider>
  );
}
