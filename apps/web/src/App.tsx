import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { useValidateSessionOnLoad } from './api/auth';
import { useDriverLayout } from './hooks/useMode';
import { AuthCallbackPage } from './pages/AuthCallbackPage';
import { CouriersPage } from './pages/CouriersPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MyDayPage } from './pages/MyDayPage';
import { OrdersPage } from './pages/OrdersPage';

/**
 * An unexpected status badge crashed the entire app once (black screen on /routes).
 * Defensive boundary: degrade with a message, not a dead page.
 */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(_: Error, info: ErrorInfo) {
    console.error('Uncaught UI error:', info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6 text-center">
          <p className="text-lg font-semibold text-slate-900">Something went wrong on this screen</p>
          <p className="max-w-md text-sm text-slate-500">
            The page encountered an unexpected error. Data was not lost —
            reload to continue.
          </p>
          <button
            type="button"
            onClick={() => location.reload()}
            className="mt-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// MapLibre is heavy (~1MB) — only loads when opening /routes.
const RoutesPage = lazy(() =>
  import('./pages/RoutesPage').then((m) => ({ default: m.RoutesPage })),
);

// End customer public page (WhatsApp link) — also loads MapLibre;
// lazy so it doesn't weigh down the initial dashboard bundle.
const TrackOrderPage = lazy(() =>
  import('./pages/TrackOrderPage').then((m) => ({ default: m.TrackOrderPage })),
);

/** Index route: same URL, two products — 'driver' account opens "My day"
 *  (photo capture + own route), 'store' account opens management dashboard.
 *  Undefined mode (demo/offline) = store, which is what always existed. */
function HomePage() {
  return useDriverLayout() ? <MyDayPage /> : <DashboardPage />;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false, // fails fast to mock fallback (pilot sometimes runs without API)
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

export default function App() {
  // token without me on load (half session) → validates with GET /auth/me;
  // 401 clears storage silently and continues in demo mode.
  useValidateSessionOnLoad();

  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            {/* End of SSO flow — API backend redirects here with
                ?token=<jwt> (or ?error=). Outside Layout: standalone screen. */}
            <Route path="/auth-callback" element={<AuthCallbackPage />} />

            {/* End customer public tracking — OUTSIDE Dashboard Layout:
                no sidebar/topbar/login, mobile-first standalone page
                (whoever opens is on mobile, coming from a link). */}
            <Route
              path="/track/:orderId"
              element={
                <Suspense
                  fallback={
                    <div className="flex h-screen items-center justify-center text-sm text-slate-400">
                      Loading...
                    </div>
                  }
                >
                  <TrackOrderPage />
                </Suspense>
              }
            />

            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="my-day" element={<MyDayPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route
                path="routes"
                element={
                  <Suspense
                    fallback={
                      <div className="flex h-64 items-center justify-center text-sm text-slate-400">
                        Loading map...
                      </div>
                    }
                  >
                    <RoutesPage />
                  </Suspense>
                }
              />
              <Route path="couriers" element={<CouriersPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ErrorBoundary>
    </QueryClientProvider>
  );
}
