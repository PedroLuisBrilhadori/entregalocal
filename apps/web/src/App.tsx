import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { EntregadoresPage } from './pages/EntregadoresPage';
import { LoginPage } from './pages/LoginPage';
import { PedidosPage } from './pages/PedidosPage';

// MapLibre é pesado (~1MB) — só carrega quem abre /rotas.
const RotasPage = lazy(() =>
  import('./pages/RotasPage').then((m) => ({ default: m.RotasPage })),
);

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
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<Layout />}>
            <Route index element={<DashboardPage />} />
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
    </QueryClientProvider>
  );
}
