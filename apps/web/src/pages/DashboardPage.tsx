import type { ComponentType } from 'react';
import { useCouriers, useOrders } from '../hooks/queries';
import { DEMO_COMPANY_NAME, MOCK_AVG_TIME_MIN, mockBatteries } from '../api/mock';
import { isToday } from '../lib/format';
import { ModeSelector } from '../components/ModeSelector';
import { OfflineNotice } from '../components/OfflineNotice';
import { OrderStatusBadge } from '../components/StatusBadge';
import { IconBattery, IconClock, IconPackage, IconRoutes } from '../components/icons';

interface StatCardProps {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
}

function StatCard({ icon: Icon, label, value, sub }: StatCardProps) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center gap-2.5 text-slate-500">
        <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
          <Icon className="h-4 w-4" />
        </span>
        <span className="text-sm font-medium">{label}</span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{sub}</p>
    </div>
  );
}

export function DashboardPage() {
  const { orders, offline } = useOrders();
  const { couriers } = useCouriers();

  const todayOrders = orders.filter((p) => isToday(p.createdAt));
  const deliveredToday = todayOrders.filter((p) => p.status === 'delivered').length;
  const inProgressOrders = orders.filter((p) =>
    ['assigned', 'picked_up', 'in_transit'].includes(p.status),
  ).length;
  const couriersOnRoute = couriers.filter((e) => e.status === 'on_route').length;
  const avgBattery = Math.round(
    mockBatteries.reduce((acc, b) => acc + b.batteryLevel, 0) / mockBatteries.length,
  );

  const latestOrders = [...orders]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* 1 question, once: store × driver — discrete banner, disappears on answer */}
      <ModeSelector />

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Overview</h1>
        <p className="text-sm text-slate-500">Summary of today at {DEMO_COMPANY_NAME}.</p>
      </div>

      <OfflineNotice show={offline} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={IconPackage}
          label="Deliveries today"
          value={String(todayOrders.length)}
          sub={`${deliveredToday} delivered · ${todayOrders.length - deliveredToday} pending`}
        />
        <StatCard
          icon={IconRoutes}
          label="Couriers on route"
          value={String(couriersOnRoute)}
          sub={`${inProgressOrders} order${inProgressOrders === 1 ? '' : 's'} in progress`}
        />
        <StatCard
          icon={IconClock}
          label="Average time"
          value={`${MOCK_AVG_TIME_MIN} min`}
          sub="per delivery (demo data)"
        />
        <StatCard
          icon={IconBattery}
          label="Average battery"
          value={`${avgBattery}%`}
          sub={`${couriers.length} registered couriers`}
        />
      </div>

      <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Recent orders</h2>
          <span className="text-xs text-slate-500">{orders.length} total</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {latestOrders.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">{p.customerName}</p>
                <p className="truncate text-xs text-slate-500">{p.addressText}</p>
              </div>
              <OrderStatusBadge status={p.status} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
