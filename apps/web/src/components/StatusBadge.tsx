import type {
  CourierStatus,
  CourierVehicle,
  OrderStatus,
  RouteStatus,
  StopStatus,
} from '../api/types';

const ORDER: Record<OrderStatus, { label: string; cls: string }> = {
  created: { label: 'created', cls: 'bg-slate-100 text-slate-700 ring-slate-500/20' },
  assigned: { label: 'assigned', cls: 'bg-indigo-50 text-indigo-700 ring-indigo-500/20' },
  picked_up: { label: 'picked up', cls: 'bg-amber-50 text-amber-800 ring-amber-500/30' },
  in_transit: { label: 'in transit', cls: 'bg-sky-50 text-sky-700 ring-sky-500/20' },
  delivered: { label: 'delivered', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-500/20' },
  failed: { label: 'failed', cls: 'bg-rose-50 text-rose-700 ring-rose-500/20' },
};

const STOP: Record<StopStatus, { label: string; cls: string }> = {
  pending: { label: 'pending', cls: 'bg-slate-100 text-slate-700 ring-slate-500/20' },
  en_route: { label: 'en route', cls: 'bg-sky-50 text-sky-700 ring-sky-500/20' },
  arrived: { label: 'arrived', cls: 'bg-amber-50 text-amber-800 ring-amber-500/30' },
  delivered: { label: 'delivered', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-500/20' },
  failed: { label: 'failed', cls: 'bg-rose-50 text-rose-700 ring-rose-500/20' },
};

const COURIER: Record<CourierStatus, { label: string; cls: string; dot: string }> = {
  offline: { label: 'offline', cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' },
  available: { label: 'available', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-500/20', dot: 'bg-emerald-500' },
  on_route: { label: 'on route', cls: 'bg-sky-50 text-sky-700 ring-sky-500/20', dot: 'bg-sky-500' },
};

const VEHICLE: Record<CourierVehicle, string> = {
  motorcycle: 'Motorcycle',
  bicycle: 'Bicycle',
  car: 'Car',
};

const ROUTE: Record<RouteStatus, { label: string; cls: string; dot: string }> = {
  planned: { label: 'planned', cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' },
  in_progress: { label: 'in progress', cls: 'bg-sky-50 text-sky-700 ring-sky-500/20', dot: 'bg-sky-500' },
  completed: { label: 'completed', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-500/20', dot: 'bg-emerald-500' },
};

function Badge({ label, cls, dot }: { label: string; cls: string; dot?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />}
      {label}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  // fallback: unknown status must never crash the entire page
  const cfg = ORDER[status] ?? { label: status, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20' };
  return <Badge label={cfg.label} cls={cfg.cls} />;
}

export function StopStatusBadge({ status }: { status: StopStatus }) {
  const cfg = STOP[status] ?? { label: status, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20' };
  return <Badge label={cfg.label} cls={cfg.cls} />;
}

export function CourierStatusBadge({ status }: { status: CourierStatus }) {
  const cfg = COURIER[status] ?? { label: status, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' };
  return <Badge label={cfg.label} cls={cfg.cls} dot={cfg.dot} />;
}

export function RouteStatusBadge({ status }: { status: RouteStatus }) {
  const cfg = ROUTE[status] ?? { label: status, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' };
  return <Badge label={cfg.label} cls={cfg.cls} dot={cfg.dot} />;
}

export function VehicleBadge({ vehicle }: { vehicle: CourierVehicle }) {
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      {VEHICLE[vehicle] ?? vehicle}
    </span>
  );
}
