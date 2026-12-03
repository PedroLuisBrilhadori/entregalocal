import { NavLink, Outlet, useNavigate } from 'react-router';
import type { ComponentType } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '../api/auth';
import { DEMO_COMPANY_NAME } from '../api/mock';
import { useDriverLayout } from '../hooks/useMode';
import {
  IconCouriers,
  IconDashboard,
  IconLogo,
  IconOrders,
  IconRoutes,
  IconSun,
} from './icons';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
}

/** Store nav (merchant): complete management dashboard. */
const NAV_STORE: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: IconDashboard, end: true },
  { to: '/orders', label: 'Orders', icon: IconOrders },
  { to: '/routes', label: 'Routes', icon: IconRoutes },
  { to: '/couriers', label: 'Couriers', icon: IconCouriers },
];

/** Driver nav (delivers for marketplaces): lean — doesn't manage couriers or
 *  store dashboard, only own day and own route. */
const NAV_DRIVER: NavItem[] = [
  { to: '/', label: 'My day', icon: IconSun, end: true },
  { to: '/routes', label: 'My route', icon: IconRoutes },
  { to: '/orders', label: 'Orders', icon: IconOrders },
];

/**
 * Dashboard layout: fixed dark sidebar (collapses to icons only on <768px),
 * topbar with active company (session or demo) and light content. Two
 * nav sets in the same code — store × driver (same APIs).
 */
export function Layout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { company, loggedIn, logout } = useSession();
  const isDriver = useDriverLayout();
  const nav = isDriver ? NAV_DRIVER : NAV_STORE;

  const companyName = company?.name ?? DEMO_COMPANY_NAME;
  const demo = !loggedIn;

  function onLogout() {
    logout();
    queryClient.clear(); // session cache doesn't leak to demo mode
    navigate('/login');
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-40 flex w-16 flex-col bg-slate-900 md:w-56">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-800 px-3 md:px-4">
          <IconLogo className="h-7 w-7 shrink-0" />
          <span className="hidden text-base font-semibold tracking-tight text-white md:inline">
            entrega<span className="text-teal-400">local</span>
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-2 py-4 md:px-3">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={label}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`h-5 w-5 shrink-0 ${isActive ? 'text-teal-400' : ''}`} />
                  <span className="hidden md:inline">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="hidden border-t border-slate-800 px-4 py-3 text-[11px] leading-relaxed text-slate-500 md:block">
          Cravinhos/SP pilot
          {demo && (
            <>
              <br />
              demo data
            </>
          )}
        </div>
      </aside>

      <div className="flex min-h-screen flex-col pl-16 md:pl-56">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 md:px-6">
          <span className="hidden text-xs text-slate-500 sm:block">Pilot · Cravinhos/SP</span>

          <div className="flex min-w-0 items-center gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="truncate text-sm font-semibold text-slate-900" title={companyName}>
                {companyName}
              </span>
              {demo && (
                <span className="shrink-0 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700 ring-1 ring-inset ring-teal-500/30">
                  demo
                </span>
              )}
            </div>
            {loggedIn ? (
              <button
                type="button"
                onClick={onLogout}
                className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                Log out
              </button>
            ) : (
              <NavLink
                to="/login"
                className="shrink-0 rounded-lg bg-teal-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
              >
                Log in
              </NavLink>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
