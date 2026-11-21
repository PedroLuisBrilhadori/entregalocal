import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, Marker, NavigationControl, Popup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useRotas } from '../hooks/queries';
import type { RotaDemo } from '../api/mock';
import { OfflineNotice } from '../components/OfflineNotice';
import { PedidoStatusBadge } from '../components/StatusBadge';

/** Centro de Cravinhos/SP. MapLibre usa [lon, lat]; a spec cita [-21.342, -47.731] (lat, lon). */
const CRAVINHOS: [number, number] = [-47.731, -21.342];

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}

function MapaRota({ rota }: { rota: RotaDemo }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = new MapLibreMap({
      container,
      style: 'https://tiles.openfreemap.org/styles/liberty', // tiles OpenFreeMap, sem API key
      center: CRAVINHOS,
      zoom: 14,
    });
    map.addControl(new NavigationControl(), 'bottom-right');

    const markers: Marker[] = [];

    map.on('load', () => {
      // polilinha da rota (uma rota demo)
      map.addSource('rota-demo', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: rota.coordenadas },
            },
          ],
        },
      });
      map.addLayer({
        id: 'rota-demo-line',
        type: 'line',
        source: 'rota-demo',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0f766e', 'line-width': 5, 'line-opacity': 0.85 },
      });

      // origem (comércio)
      const origemEl = document.createElement('div');
      origemEl.className =
        'flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white shadow ring-2 ring-white';
      origemEl.textContent = 'P';
      origemEl.title = rota.partidaNome;
      markers.push(new Marker({ element: origemEl }).setLngLat([rota.partidaLon, rota.partidaLat]).addTo(map));

      // paradas numeradas
      for (const parada of rota.paradas) {
        const el = document.createElement('div');
        el.className =
          'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white shadow ring-2 ring-white';
        el.textContent = String(parada.ordem);
        markers.push(
          new Marker({ element: el })
            .setLngLat([parada.lon, parada.lat])
            .setPopup(
              new Popup({ offset: 12, closeButton: false }).setHTML(
                `<strong>Parada ${parada.ordem}</strong><br/>${escapeHtml(parada.clienteNome)}<br/>${escapeHtml(parada.enderecoTexto)}`,
              ),
            )
            .addTo(map),
        );
      }
    });

    return () => {
      for (const marker of markers) marker.remove();
      map.remove();
    };
  }, [rota]);

  return <div ref={containerRef} className="h-96 w-full lg:h-[560px]" role="application" aria-label="Mapa da rota em Cravinhos" />;
}

export function RotasPage() {
  const { rotas, offline } = useRotas();
  const rota = rotas.find((r) => r.status === 'em_andamento') ?? rotas[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Rotas</h1>
        <p className="text-sm text-slate-500">
          Acompanhe a rota do dia no mapa — paradas na ordem planejada.
        </p>
      </div>

      <OfflineNotice show={offline} />

      {rota ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="overflow-hidden rounded-xl shadow-sm ring-1 ring-slate-200">
            <MapaRota rota={rota} />
          </div>

          <div className="flex flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            <div className="border-b border-slate-200 px-4 py-3.5">
              <p className="text-sm font-semibold text-slate-900">Rota de hoje</p>
              <p className="text-xs text-slate-500">
                {rota.entregadorNome} · saída de {rota.partidaNome}
              </p>
            </div>

            <ol className="flex-1 divide-y divide-slate-100">
              <li className="flex items-center gap-3 bg-slate-50 px-4 py-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white">
                  P
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">{rota.partidaNome}</p>
                  <p className="text-xs text-slate-500">ponto de partida</p>
                </div>
              </li>

              {rota.paradas.map((parada) => (
                <li key={parada.pedidoId} className="flex items-center gap-3 px-4 py-3">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ring-2 ring-inset ${
                      parada.status === 'entregue'
                        ? 'bg-emerald-50 text-emerald-700 ring-emerald-500/40'
                        : 'bg-teal-600 text-white ring-teal-600/30'
                    }`}
                  >
                    {parada.ordem}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm font-medium ${
                        parada.status === 'entregue' ? 'text-slate-400 line-through' : 'text-slate-800'
                      }`}
                    >
                      {parada.clienteNome}
                    </p>
                    <p className="truncate text-xs text-slate-500">{parada.enderecoTexto}</p>
                  </div>
                  <PedidoStatusBadge status={parada.status} />
                </li>
              ))}
            </ol>

            <p className="border-t border-slate-200 px-4 py-2.5 text-xs text-slate-400">
              {rota.paradas.filter((p) => p.status === 'entregue').length} de {rota.paradas.length}{' '}
              paradas concluídas
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-white px-4 py-10 text-center text-slate-400 shadow-sm ring-1 ring-slate-200">
          Nenhuma rota planejada para hoje.
        </div>
      )}
    </div>
  );
}
