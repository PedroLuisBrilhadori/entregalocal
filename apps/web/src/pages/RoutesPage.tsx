import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, Popup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { DEMO_ORIGIN } from '../api/client';
import { todayISO } from '../api/mock';
import type { PlanBatchResult, Route } from '../api/types';
import { useCouriers, useDeleteRoute, useOrders, usePlanRoutes, useRoutes } from '../hooks/queries';
import { Modal } from '../components/Modal';
import { OfflineNotice } from '../components/OfflineNotice';
import { RouteStatusBadge, StopStatusBadge, VehicleBadge } from '../components/StatusBadge';
import { IconAlert, IconCheck, IconClose, IconRoutes, IconTrash } from '../components/icons';

/** Center of Cravinhos/SP. MapLibre uses [lon, lat]; the spec cites [-21.342, -47.731] (lat, lon). */
const CRAVINHOS: [number, number] = [-47.731, -21.342];

/** Local OSRM (infra/docker-compose.yml :5001) — route path geometry on the map. */
const OSRM_URL = import.meta.env.VITE_OSRM_URL ?? 'http://localhost:5001';

/** 'YYYY-MM-DD' (local) → 'mm/dd/yyyy' — day filter display. */
function formatISODate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return day && month && year ? `${month}/${day}/${year}` : iso;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}

/** Real route geometry from OSRM (driving profile), origin + stops in order.
 *  Returns null on error/timeout (2s) — caller falls back to straight line. */
async function fetchOsrmGeometry(points: [number, number][]): Promise<[number, number][] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const coords = points.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';');
    const res = await fetch(
      `${OSRM_URL}/route/v1/driving/${coords}?overview=full&geometries=geojson`,
      { signal: controller.signal },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      routes?: { geometry?: { coordinates?: [number, number][] } }[];
    };
    return body.routes?.[0]?.geometry?.coordinates ?? null;
  } catch {
    return null; // OSRM offline/timeout — straight-line fallback
  } finally {
    clearTimeout(timer);
  }
}

function RouteMap({ route }: { route: Route }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [loaded, setLoaded] = useState(false);
  /** true = fallback path (straight line), false = real OSRM geometry */
  const [approximate, setApproximate] = useState(true);

  // single base map creation
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = new MapLibreMap({
      container,
      style: 'https://tiles.openfreemap.org/styles/liberty', // OpenFreeMap tiles, no API key
      center: CRAVINHOS,
      zoom: 14,
    });
    map.addControl(new NavigationControl(), 'bottom-right');
    map.on('load', () => setLoaded(true));
    mapRef.current = map;
    return () => {
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // draw/cleanup per selected route
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;

    const georeferencedStops = route.stops.filter(
      (s): s is typeof s & { lat: number; lon: number } => s.lat != null && s.lon != null,
    );
    const points: [number, number][] = [
      [DEMO_ORIGIN.lon, DEMO_ORIGIN.lat],
      ...georeferencedStops.map((s) => [s.lon, s.lat] as [number, number]),
    ];

    // clear previous route drawing
    for (const marker of markersRef.current) marker.remove();
    markersRef.current = [];
    if (map.getLayer('route-line')) map.removeLayer('route-line');
    if (map.getSource('route')) map.removeSource('route');

    const drawLine = (coordinates: [number, number][], straight: boolean) => {
      map.addSource('route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates },
        },
      });
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: straight
          ? { 'line-color': '#64748b', 'line-width': 3, 'line-opacity': 0.75, 'line-dasharray': [2, 2] }
          : { 'line-color': '#0f766e', 'line-width': 5, 'line-opacity': 0.85 },
      });
    };

    // immediate fallback (straight line) while real geometry loads
    drawLine(points, true);
    setApproximate(true);

    let cancelled = false;
    if (points.length >= 2) {
      void fetchOsrmGeometry(points).then((coords) => {
        if (cancelled || !coords || mapRef.current !== map) return;
        if (map.getLayer('route-line')) map.removeLayer('route-line');
        if (map.getSource('route')) map.removeSource('route');
        drawLine(coords, false);
        setApproximate(false);
      });
    }

    // origin (store)
    const originEl = document.createElement('div');
    originEl.className =
      'flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white shadow ring-2 ring-white';
    originEl.textContent = 'P';
    originEl.title = 'Origin — demo company';
    markersRef.current.push(
      new Marker({ element: originEl }).setLngLat(points[0]).addTo(map),
    );

    // numbered stops (popup with ETA)
    for (const stop of georeferencedStops) {
      const el = document.createElement('div');
      el.className =
        'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white shadow ring-2 ring-white';
      el.textContent = String(stop.sequence);
      const etaLabel = stop.etaMin != null ? ` · ETA ${stop.etaMin} min` : '';
      markersRef.current.push(
        new Marker({ element: el })
          .setLngLat([stop.lon, stop.lat])
          .setPopup(
            new Popup({ offset: 12, closeButton: false }).setHTML(
              `<strong>Stop ${stop.sequence}</strong>${etaLabel}<br/>${escapeHtml(stop.customerName)}<br/>${escapeHtml(stop.addressText)}`,
            ),
          )
          .addTo(map),
      );
    }

    // fit bounds to origin + stops
    const bounds = new LngLatBounds();
    for (const p of points) bounds.extend(p);
    map.fitBounds(bounds, { padding: 48, maxZoom: 16 });

    return () => {
      cancelled = true;
    };
  }, [route, loaded]);

  return (
    <div className="relative h-96 w-full lg:h-[560px]">
      <div
        ref={containerRef}
        className="h-full w-full"
        role="application"
        aria-label="Route map in Cravinhos"
      />
      {approximate && route.stops.length > 0 && (
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-500 shadow-sm ring-1 ring-slate-200 backdrop-blur">
          approximate path (straight line)
        </span>
      )}
    </div>
  );
}

function RouteCard({
  route,
  selected,
  onSelect,
  onDelete,
}: {
  route: Route;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const completedCount = route.stops.filter((s) => s.status === 'delivered').length;

  /** native confirm() — the discrete button only appears on the selected card. */
  function onAskDelete() {
    if (window.confirm("Delete this route? Orders will return to 'created'.")) {
      onDelete();
    }
  }

  return (
    <div
      className={`overflow-hidden rounded-xl bg-white shadow-sm transition-colors ${
        selected ? 'ring-2 ring-teal-500' : 'ring-1 ring-slate-200'
      }`}
    >
      <div className="flex items-center">
        <button type="button" onClick={onSelect} className="min-w-0 flex-1 px-4 py-3 text-left hover:bg-slate-50/70">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold text-slate-900">{route.courierName}</p>
            <RouteStatusBadge status={route.status} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {route.stops.length} stop{route.stops.length === 1 ? '' : 's'} · ~{route.estimatedDurationMin} min
            {route.status !== 'planned' && ` · ${completedCount} delivered`}
          </p>
        </button>
        {selected && (
          <button
            type="button"
            onClick={onAskDelete}
            title="Delete route"
            aria-label={`Delete route for ${route.courierName}`}
            className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-600"
          >
            <IconTrash className="h-4 w-4" />
          </button>
        )}
      </div>

      {selected && (
        <ol className="divide-y divide-slate-100 border-t border-slate-100">
          <li className="flex items-center gap-3 bg-slate-50 px-4 py-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white">
              P
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">Origin — demo company</p>
              <p className="text-xs text-slate-500">
                {DEMO_ORIGIN.lat.toFixed(4)}, {DEMO_ORIGIN.lon.toFixed(4)}
              </p>
            </div>
          </li>
          {route.stops.map((stop) => (
            <li key={stop.orderId} className="flex items-center gap-3 px-4 py-2.5">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ring-2 ring-inset ${
                  stop.status === 'delivered'
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-500/40'
                    : 'bg-teal-600 text-white ring-teal-600/30'
                }`}
              >
                {stop.sequence}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-sm font-medium ${
                    stop.status === 'delivered' ? 'text-slate-400 line-through' : 'text-slate-800'
                  }`}
                >
                  {stop.customerName}
                </p>
                <p className="truncate text-xs text-slate-500">{stop.addressText}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StopStatusBadge status={stop.status} />
                {stop.etaMin != null && (
                  <span className="text-[11px] text-slate-400">ETA {stop.etaMin} min</span>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function PlanRouteModal({
  open,
  onClose,
  onPlanned,
}: {
  open: boolean;
  onClose: () => void;
  onPlanned: (result: PlanBatchResult) => void;
}) {
  const { orders } = useOrders();
  const { couriers } = useCouriers();
  const [orderIds, setOrderIds] = useState<ReadonlySet<string>>(new Set());
  const [courierIds, setCourierIds] = useState<ReadonlySet<string>>(new Set());
  const mutation = usePlanRoutes();

  // only enters planning: status 'created' AND coordinate filled
  const createdOrders = orders.filter((p) => p.status === 'created');
  const withoutCoords = createdOrders.filter((p) => p.lat == null || p.lon == null);
  const plannable = createdOrders.filter((p) => p.lat != null && p.lon != null);
  const availableCouriers = couriers.filter((e) => e.status === 'available');

  const valid = orderIds.size >= 1 && courierIds.size >= 1;

  function toggleSelection(set: ReadonlySet<string>, id: string): Set<string> {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid || mutation.isPending) return;
    mutation.mutate(
      { courierIds: [...courierIds], orderIds: [...orderIds] },
      {
        onSuccess: (result) => {
          setOrderIds(new Set());
          setCourierIds(new Set());
          onPlanned(result);
        },
      },
    );
  }

  const sectionTitle = 'mb-1.5 block text-sm font-medium text-slate-700';
  const listCls =
    'max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg ring-1 ring-slate-200';

  return (
    <Modal open={open} title="Plan route" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
          <div>
            <label className={sectionTitle}>
              Orders{' '}
              <span className="font-normal text-slate-400">
                · {orderIds.size} of {plannable.length} selected
              </span>
            </label>
            {withoutCoords.length > 0 && (
              <p className="mb-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-500/30">
                <IconAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {withoutCoords.length} created order(s) <strong>without coordinates</strong> are left out:{' '}
                  {withoutCoords.map((p) => p.customerName).join(', ')}.
                </span>
              </p>
            )}
            {plannable.length === 0 ? (
              <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-400 ring-1 ring-slate-200">
                No orders created with coordinates — confirm the address on the map when registering.
              </p>
            ) : (
              <ul className={listCls}>
                {plannable.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 hover:bg-teal-50/60">
                      <input
                        type="checkbox"
                        checked={orderIds.has(p.id)}
                        onChange={() => setOrderIds((s) => toggleSelection(s, p.id))}
                        className="mt-0.5 h-4 w-4 accent-teal-600"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-800">
                          {p.customerName}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {p.addressText}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label className={sectionTitle}>
              Available couriers{' '}
              <span className="font-normal text-slate-400">
                · {courierIds.size} selected
              </span>
            </label>
            {availableCouriers.length === 0 ? (
              <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-400 ring-1 ring-slate-200">
                No available couriers at the moment.
              </p>
            ) : (
              <ul className={listCls}>
                {availableCouriers.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-teal-50/60">
                      <input
                        type="checkbox"
                        checked={courierIds.has(c.id)}
                        onChange={() => setCourierIds((s) => toggleSelection(s, c.id))}
                        className="h-4 w-4 accent-teal-600"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
                        {c.name}
                      </span>
                      <VehicleBadge vehicle={c.vehicle} />
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1.5 text-xs text-slate-400">
              {courierIds.size <= 1
                ? '1 courier = single route (POST /routes/plan).'
                : '2+ couriers = batch distribution (POST /routes/plan-batch).'}
            </p>
          </div>
        </div>

        {mutation.isError && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Could not plan route.'}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!valid || mutation.isPending}
            className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {mutation.isPending ? 'Planning…' : 'Plan route'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function RoutesPage() {
  const [date, setDate] = useState(todayISO);
  const { routes, offline } = useRoutes(date);
  const deleteRoute = useDeleteRoute();
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedRoute = routes.find((r) => r.id === selectedRouteId) ?? routes[0];

  function onPlanned(result: PlanBatchResult) {
    const totalDuration = result.routes.reduce((acc, r) => acc + r.durationMin, 0);
    const parts = [
      `${result.routes.length} route${result.routes.length === 1 ? '' : 's'} planned`,
      `total estimated duration of ${totalDuration} min`,
    ];
    if (result.ignored > 0) {
      parts.push(`${result.ignored} ignored order(s)`);
    }
    setSuccessMsg(parts.join(' · '));
    setModalOpen(false);
    setSelectedRouteId(null); // re-select first (fresh) route in list
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Routes</h1>
          <p className="text-sm text-slate-500">
            Plan and track daily routes — stops in optimized order.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
        >
          <IconRoutes className="h-4 w-4" />
          Plan route
        </button>
      </div>

      <OfflineNotice show={offline} />

      {deleteRoute.isError && (
        <div className="flex items-start justify-between gap-3 rounded-lg bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
          <span className="flex items-start gap-2.5">
            <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">Error deleting route</strong> —{' '}
              {deleteRoute.error instanceof Error
                ? deleteRoute.error.message
                : 'try again.'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => deleteRoute.reset()}
            className="rounded-md p-1 text-rose-600 hover:bg-rose-100"
            aria-label="Close warning"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start justify-between gap-3 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 ring-1 ring-inset ring-emerald-500/30">
          <span className="flex items-start gap-2.5">
            <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">Routes planned</strong> — {successMsg}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="rounded-md p-1 text-emerald-600 hover:bg-emerald-100"
            aria-label="Close warning"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[360px_1fr]">
        {/* left panel: day + routes */}
        <aside className="space-y-3">
          <div className="rounded-xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
            <label htmlFor="route-date" className="text-xs font-medium text-slate-500">
              Date
            </label>
            <input
              id="route-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value || todayISO())}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>

          {routes.map((route) => (
            <RouteCard
              key={route.id}
              route={route}
              selected={selectedRoute?.id === route.id}
              onSelect={() => setSelectedRouteId(route.id)}
              onDelete={() => deleteRoute.mutate(route.id)}
            />
          ))}

          {routes.length === 0 && (
            <div className="rounded-xl bg-white px-4 py-6 text-center text-sm text-slate-400 shadow-sm ring-1 ring-slate-200">
              No routes for {formatISODate(date)}.
            </div>
          )}
        </aside>

        {/* selected route map */}
        {selectedRoute ? (
          <div className="overflow-hidden rounded-xl shadow-sm ring-1 ring-slate-200">
            <RouteMap route={selectedRoute} />
          </div>
        ) : (
          <div className="flex h-96 flex-col items-center justify-center gap-3 rounded-xl bg-white px-4 text-center shadow-sm ring-1 ring-slate-200 lg:h-[560px]">
            <IconRoutes className="h-8 w-8 text-slate-300" />
            <p className="text-sm text-slate-500">
              No routes for {formatISODate(date)} — plan the first one.
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
            >
              Plan route
            </button>
          </div>
        )}
      </div>

      <PlanRouteModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onPlanned={onPlanned}
      />
    </div>
  );
}
