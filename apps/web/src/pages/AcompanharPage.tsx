import { Fragment, useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useParams } from 'react-router';
import { IconAlert, IconCheck, IconClock, IconLogo } from '../components/icons';
import { useAcompanharPedido } from '../hooks/queries';
import type { PedidoStatus, PosicaoMotoboy } from '../api/types';

/**
 * Public tracking page (route /acompanhar/:pedidoId) — opened by
 * the END CUSTOMER on their phone, from a link sent by the store via
 * WhatsApp. No login, no sidebar: standalone, mobile-first, light theme.
 */

/** Center of Cravinhos/SP until position arrives ([lon, lat] — MapLibre order). */
const CRAVINHOS: [number, number] = [-47.731, -21.342];

const timeFmt = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
});

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : timeFmt.format(d);
}

const STEPS: { key: PedidoStatus; label: string }[] = [
  { key: 'criado', label: 'Created' },
  { key: 'atribuido', label: 'Assigned' },
  { key: 'coletado', label: 'Collected' },
  { key: 'a_caminho', label: 'On the way' },
  { key: 'entregue', label: 'Delivered' },
];

/** Stepper created→delivered with current step highlighted ('falhou' is handled
 *  separately, as a red state). */
function Stepper({ status }: { status: PedidoStatus }) {
  const current = STEPS.findIndex((p) => p.key === status);
  return (
    <div className="flex items-start">
      {STEPS.map((step, i) => (
        <Fragment key={step.key}>
          {i > 0 && (
            <span
              aria-hidden
              className={`mt-[13px] h-0.5 min-w-2 flex-1 rounded ${
                i <= current ? 'bg-teal-500' : 'bg-slate-200'
              }`}
            />
          )}
          <div className="flex w-14 flex-col items-center gap-1.5">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${
                i < current
                  ? 'bg-teal-500 text-white'
                  : i === current
                    ? 'bg-teal-600 text-white ring-4 ring-teal-100'
                    : 'bg-white text-slate-400 ring-1 ring-slate-200'
              }`}
            >
              {i < current ? <IconCheck className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span
              className={`text-center text-[10px] leading-tight sm:text-[11px] ${
                i <= current ? 'font-medium text-slate-700' : 'text-slate-400'
              }`}
            >
              {step.label}
            </span>
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/** Map with current courier position (pulsing marker + auto-center).
 *  Deliberately no route drawn: courier path is not exposed,
 *  only the point (privacy, design §5). */
function MapaMotoboy({ posicao }: { posicao: PosicaoMotoboy }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const [loaded, setLoaded] = useState(false);

  // single creation of base map (same OpenFreeMap style as RotasPage, no key)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = new MapLibreMap({
      container,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: CRAVINHOS,
      zoom: 14,
    });
    map.on('load', () => setLoaded(true));
    mapRef.current = map;
    return () => {
      mapRef.current = null;
      markerRef.current = null;
      map.remove();
    };
  }, []);

  // each new position (10s polling) moves the marker and re-centers smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const lngLat: [number, number] = [posicao.lon, posicao.lat];
    if (!markerRef.current) {
      const el = document.createElement('div');
      el.className = 'relative h-3.5 w-3.5';
      el.innerHTML =
        '<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-500 opacity-60"></span>' +
        '<span class="relative inline-flex h-3.5 w-3.5 rounded-full bg-teal-600 shadow ring-2 ring-white"></span>';
      markerRef.current = new Marker({ element: el }).setLngLat(lngLat).addTo(map);
      map.jumpTo({ center: lngLat, zoom: 15 });
    } else {
      markerRef.current.setLngLat(lngLat);
      map.easeTo({ center: lngLat, duration: 800 });
    }
  }, [posicao, loaded]);

  return (
    <div
      ref={containerRef}
      className="h-72 w-full sm:h-80"
      role="application"
      aria-label="Map showing current courier position"
    />
  );
}

export function AcompanharPage() {
  const { pedidoId } = useParams();
  const { data: dados, isError, error, isFetching } =
    useAcompanharPedido(pedidoId ?? '');

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 w-full max-w-xl items-center gap-2.5 px-4">
          <IconLogo className="h-7 w-7" />
          <span className="text-base font-semibold tracking-tight">
            entrega<span className="text-teal-600">local</span>
          </span>
          {isFetching && dados && (
            <span className="ml-auto text-xs text-slate-400" aria-live="polite">
              updating…
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 py-6">
        {/* first load: loading or friendly error (page doesn't break) */}
        {!dados ? (
          isError ? (
            <div className="rounded-xl bg-white px-4 py-10 text-center shadow-sm ring-1 ring-slate-200">
              {error instanceof Error && error.message.includes('404') ? (
                <>
                  <p className="font-semibold text-slate-800">Order not found</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Please check the link you received from the store.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-800">
                    Unable to update right now
                  </p>
                  <p className="mt-1 text-sm text-slate-500">trying again…</p>
                </>
              )}
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center">
              <span className="text-sm text-slate-400">Loading your order…</span>
            </div>
          )
        ) : (
          <>
            {/* refetch failed but we have data: keep old screen + warning */}
            {isError && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30"
              >
                <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                unable to update right now, trying again…
              </div>
            )}

            <div>
              <h1 className="text-xl font-semibold tracking-tight">
                Hello, {dados.clientePrimeiroNome}
              </h1>
              <p className="text-sm text-slate-500">
                Track your order in real time
              </p>
            </div>

            {dados.status === 'falhou' ? (
              <div className="flex items-start gap-3 rounded-xl bg-rose-50 px-4 py-4 ring-1 ring-inset ring-rose-500/30">
                <IconAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div>
                  <p className="font-semibold text-rose-800">Delivery not completed</p>
                  <p className="mt-0.5 text-sm text-rose-700">
                    This delivery could not be completed. Contact the store to arrange a new delivery.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="rounded-xl bg-white px-3 py-5 shadow-sm ring-1 ring-slate-200 sm:px-4">
                  <Stepper status={dados.status} />
                </div>

                {dados.status === 'entregue' ? (
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-600 px-5 py-4 text-white shadow-sm">
                    <IconCheck className="h-7 w-7 shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-emerald-100">yay!</p>
                      <p className="text-lg font-bold leading-tight">Order delivered</p>
                    </div>
                  </div>
                ) : (
                  dados.etaMin != null && (
                    <div className="flex items-center gap-4 rounded-xl bg-teal-600 px-5 py-4 text-white shadow-sm">
                      <IconClock className="h-8 w-8 shrink-0 opacity-80" />
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-100">
                          estimated arrival
                        </p>
                        <p className="text-2xl font-bold leading-tight">
                          in ~{dados.etaMin} min
                        </p>
                      </div>
                    </div>
                  )
                )}

                {dados.posicaoMotoboy != null ? (
                  <div className="overflow-hidden rounded-xl shadow-sm ring-1 ring-slate-200">
                    <MapaMotoboy posicao={dados.posicaoMotoboy} />
                  </div>
                ) : (
                  dados.status === 'a_caminho' && (
                    <div className="rounded-xl bg-white px-4 py-5 text-center text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
                      Your order is out for delivery — the map will appear shortly
                    </div>
                  )
                )}
              </>
            )}

            <p className="pt-1 text-center text-xs text-slate-400">
              updated at {formatTime(dados.atualizadoEm)} · updates automatically
            </p>
          </>
        )}
      </main>

      <footer className="mx-auto w-full max-w-xl px-4 pb-6 text-center text-xs text-slate-400">
        entregalocal · Cravinhos/SP pilot
      </footer>
    </div>
  );
}
