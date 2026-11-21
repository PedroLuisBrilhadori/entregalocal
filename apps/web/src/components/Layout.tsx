import { NavLink, Outlet } from 'react-router';
import type { ComponentType } from 'react';
import { EMPRESA_DEMO_NOME } from '../api/mock';
import {
  IconDashboard,
  IconEntregadores,
  IconLogo,
  IconPedidos,
  IconRotas,
} from './icons';

interface ItemNav {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
}

const NAV: ItemNav[] = [
  { to: '/', label: 'Dashboard', icon: IconDashboard, end: true },
  { to: '/pedidos', label: 'Pedidos', icon: IconPedidos },
  { to: '/rotas', label: 'Rotas', icon: IconRotas },
  { to: '/entregadores', label: 'Entregadores', icon: IconEntregadores },
];

/**
 * Layout do dashboard: sidebar escura fixa (colapsa p/ só ícones em <768px),
 * topbar com a empresa demo e o conteúdo claro.
 */
export function Layout() {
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
          {NAV.map(({ to, label, icon: Icon, end }) => (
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
          piloto Cravinhos/SP
          <br />
          dados de demonstração
        </div>
      </aside>

      <div className="flex min-h-screen flex-col pl-16 md:pl-56">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 md:px-6">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-semibold text-slate-900">{EMPRESA_DEMO_NOME}</span>
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700 ring-1 ring-inset ring-teal-500/30">
              demo
            </span>
          </div>
          <span className="hidden text-xs text-slate-500 sm:block">Piloto · Cravinhos/SP</span>
        </header>

        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
