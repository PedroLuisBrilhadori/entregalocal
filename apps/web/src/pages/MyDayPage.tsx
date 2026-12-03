import { Link } from 'react-router';
import { useSession } from '../api/auth';
import { todayISO } from '../api/mock';
import type { PlanType } from '../api/types';
import { isToday } from '../lib/format';
import { useOrders, useRoutes } from '../hooks/queries';
import { useActivatePlan, useModePlan } from '../hooks/useMode';
import { PhotoCapture } from '../components/PhotoCapture';
import { OfflineNotice } from '../components/OfflineNotice';
import { IconPackage, IconRoutes, IconSun } from '../components/icons';

const PLAN_LABEL: Record<PlanType, string> = {
  trial: 'Free trial',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

/** 'YYYY-MM-DDThh:mm...' → 'mm/dd/yyyy' (plan validity). */
function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-');
  return day && month && year ? `${month}/${day}/${year}` : iso;
}

/**
 * Driver mode home (rendered on index route when account is
 * 'driver'): marketplace couriers open their phone, photograph the
 * batch and head out — plan, capture and day summary in a single screen.
 */
export function MyDayPage() {
  const { user } = useSession();
  const { data: modePlan, isError: modeOffline } = useModePlan();
  const activatePlan = useActivatePlan();
  const { orders, offline } = useOrders();
  const { routes } = useRoutes(todayISO());

  const firstName = user?.name.split(/\s+/)[0] ?? 'Driver';
  const todayOrders = orders.filter((p) => isToday(p.createdAt));
  const deliveredToday = todayOrders.filter((p) => p.status === 'delivered').length;
  const todayRoute = routes[0];
  const completedStops =
    todayRoute?.stops.filter((s) => s.status === 'delivered').length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">My day</h1>
        <p className="text-sm text-slate-500">
          Good work, {firstName} — photograph the batch and we'll build the rest.
        </p>
      </div>

      <OfflineNotice show={offline} />

      {/* account plan */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-5 py-4 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-2.5">
          <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
            <IconSun className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {PLAN_LABEL[modePlan?.planType ?? 'trial']}
              {modePlan?.planActive === false && (
                <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-500/30">
                  expired
                </span>
              )}
            </p>
            <p className="text-xs text-slate-500">
              {modePlan?.planValidUntil
                ? `valid until ${formatDate(modePlan.planValidUntil)}`
                : 'pilot — no expiration date'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {(['daily', 'weekly'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => activatePlan.mutate(type)}
              disabled={activatePlan.isPending}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                modePlan?.planType === type
                  ? 'bg-teal-600 text-white ring-teal-600'
                  : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {PLAN_LABEL[type]} plan
            </button>
          ))}
        </div>
      </div>

      {modeOffline && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30">
          Could not reach the server to check your plan — capture below continues to work.
        </p>
      )}

      {/* home heart: photo batch capture */}
      <PhotoCapture />

      {/* day summary */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/orders"
          className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-colors hover:ring-teal-300"
        >
          <div className="flex items-center gap-2.5 text-slate-500">
            <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
              <IconPackage className="h-4 w-4" />
            </span>
            <span className="text-sm font-medium">Today's orders</span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">
            {todayOrders.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {deliveredToday} delivered · {todayOrders.length - deliveredToday} pending
          </p>
        </Link>

        <Link
          to="/routes"
          className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-colors hover:ring-teal-300"
        >
          <div className="flex items-center gap-2.5 text-slate-500">
            <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
              <IconRoutes className="h-4 w-4" />
            </span>
            <span className="text-sm font-medium">Today's route</span>
          </div>
          {todayRoute ? (
            <>
              <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">
                ~{todayRoute.estimatedDurationMin} <span className="text-base font-medium">min</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {todayRoute.stops.length} stop{todayRoute.stops.length === 1 ? '' : 's'} ·{' '}
                {completedStops} completed
              </p>
            </>
          ) : (
            <>
              <p className="mt-3 text-base font-semibold text-slate-400">No route yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Photographed the batch? The route comes out along with the orders.
              </p>
            </>
          )}
        </Link>
      </div>
    </div>
  );
}
