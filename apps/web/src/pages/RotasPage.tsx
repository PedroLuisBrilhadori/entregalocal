import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, Popup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ORIGEM_DEMO } from '../api/client';
import { hojeISO } from '../api/mock';
import type { PlanejarLoteResultado, RotaApi } from '../api/types';
import { useEntregadores, useExcluirRota, usePedidos, usePlanejarRotas, useRotas } from '../hooks/queries';
import { Modal } from '../components/Modal';
import { OfflineNotice } from '../components/OfflineNotice';
import { PedidoStatusBadge, RotaStatusBadge, VeiculoBadge } from '../components/StatusBadge';
import { IconAlert, IconCheck, IconClose, IconRotas, IconTrash } from '../components/icons';

/** Centro de Cravinhos/SP. MapLibre usa [lon, lat]; a spec cita [-21.342, -47.731] (lat, lon). */
const CRAVINHOS: [number, number] = [-47.731, -21.342];

/** OSRM local (infra/docker-compose.yml :5001) — geometria do traçado no mapa. */
const OSRM_URL = import.meta.env.VITE_OSRM_URL ?? 'http://localhost:5001';

/** 'YYYY-MM-DD' (local) → 'dd/mm/aaaa' — exibição do filtro de dia. */
function formatarDataISO(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return dia && mes && ano ? `${dia}/${mes}/${ano}` : iso;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}

/** Geometria real da rota no OSRM (profile driving), origem + paradas na ordem.
 *  Retorna null em erro/timeout (2s) — o chamador cai no fallback de linha reta. */
async function buscarGeometriaOsrm(pontos: [number, number][]): Promise<[number, number][] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const coords = pontos.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';');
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
    return null; // OSRM offline/timeout — fallback linha reta
  } finally {
    clearTimeout(timer);
  }
}

function MapaRota({ rota }: { rota: RotaApi }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [carregado, setCarregado] = useState(false);
  /** true = traçado de fallback (linha reta), false = geometria real do OSRM */
  const [aproximada, setAproximada] = useState(true);

  // criação única do mapa base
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
    map.on('load', () => setCarregado(true));
    mapRef.current = map;
    return () => {
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // desenho/limpeza por rota selecionada
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !carregado) return;

    const pontos: [number, number][] = [
      [ORIGEM_DEMO.lon, ORIGEM_DEMO.lat],
      ...rota.paradas.map((p) => [p.lon, p.lat] as [number, number]),
    ];

    // limpa o desenho da rota anterior
    for (const marker of markersRef.current) marker.remove();
    markersRef.current = [];
    if (map.getLayer('rota-line')) map.removeLayer('rota-line');
    if (map.getSource('rota')) map.removeSource('rota');

    const desenharLinha = (coordinates: [number, number][], reta: boolean) => {
      map.addSource('rota', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates },
        },
      });
      map.addLayer({
        id: 'rota-line',
        type: 'line',
        source: 'rota',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: reta
          ? { 'line-color': '#64748b', 'line-width': 3, 'line-opacity': 0.75, 'line-dasharray': [2, 2] }
          : { 'line-color': '#0f766e', 'line-width': 5, 'line-opacity': 0.85 },
      });
    };

    // fallback imediato (linha reta) enquanto a geometria real não chega
    desenharLinha(pontos, true);
    setAproximada(true);

    let cancelado = false;
    if (pontos.length >= 2) {
      void buscarGeometriaOsrm(pontos).then((coords) => {
        if (cancelado || !coords || mapRef.current !== map) return;
        if (map.getLayer('rota-line')) map.removeLayer('rota-line');
        if (map.getSource('rota')) map.removeSource('rota');
        desenharLinha(coords, false);
        setAproximada(false);
      });
    }

    // origem (comércio)
    const origemEl = document.createElement('div');
    origemEl.className =
      'flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white shadow ring-2 ring-white';
    origemEl.textContent = 'P';
    origemEl.title = 'Origem — empresa demo';
    markersRef.current.push(
      new Marker({ element: origemEl }).setLngLat(pontos[0]).addTo(map),
    );

    // paradas numeradas (popup com ETA)
    for (const parada of rota.paradas) {
      const el = document.createElement('div');
      el.className =
        'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white shadow ring-2 ring-white';
      el.textContent = String(parada.ordem);
      markersRef.current.push(
        new Marker({ element: el })
          .setLngLat([parada.lon, parada.lat])
          .setPopup(
            new Popup({ offset: 12, closeButton: false }).setHTML(
              `<strong>Parada ${parada.ordem}</strong> · ETA ${parada.etaMin} min<br/>${escapeHtml(parada.clienteNome)}<br/>${escapeHtml(parada.enderecoTexto)}`,
            ),
          )
          .addTo(map),
      );
    }

    // enquadra origem + paradas
    const bounds = new LngLatBounds();
    for (const p of pontos) bounds.extend(p);
    map.fitBounds(bounds, { padding: 48, maxZoom: 16 });

    return () => {
      cancelado = true;
    };
  }, [rota, carregado]);

  return (
    <div className="relative h-96 w-full lg:h-[560px]">
      <div
        ref={containerRef}
        className="h-full w-full"
        role="application"
        aria-label="Mapa da rota em Cravinhos"
      />
      {aproximada && rota.paradas.length > 0 && (
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-500 shadow-sm ring-1 ring-slate-200 backdrop-blur">
          traçado aproximado (linha reta)
        </span>
      )}
    </div>
  );
}

function CardRota({
  rota,
  selecionada,
  onSelect,
  onExcluir,
}: {
  rota: RotaApi;
  selecionada: boolean;
  onSelect: () => void;
  onExcluir: () => void;
}) {
  const concluidas = rota.paradas.filter((p) => p.status === 'entregue').length;

  /** confirm() nativo — o botão discreto só aparece no card selecionado. */
  function aoPedirExclusao() {
    if (window.confirm("Excluir esta rota? Os pedidos voltam para 'criado'.")) {
      onExcluir();
    }
  }

  return (
    <div
      className={`overflow-hidden rounded-xl bg-white shadow-sm transition-colors ${
        selecionada ? 'ring-2 ring-teal-500' : 'ring-1 ring-slate-200'
      }`}
    >
      <div className="flex items-center">
        <button type="button" onClick={onSelect} className="min-w-0 flex-1 px-4 py-3 text-left hover:bg-slate-50/70">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold text-slate-900">{rota.entregadorNome}</p>
            <RotaStatusBadge status={rota.status} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {rota.paradas.length} parada{rota.paradas.length === 1 ? '' : 's'} · ~{rota.duracaoEstimadaMin} min
            {rota.status !== 'planejada' && ` · ${concluidas} entregue${concluidas === 1 ? '' : 's'}`}
          </p>
        </button>
        {selecionada && (
          <button
            type="button"
            onClick={aoPedirExclusao}
            title="Excluir rota"
            aria-label={`Excluir rota de ${rota.entregadorNome}`}
            className="mr-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-600"
          >
            <IconTrash className="h-4 w-4" />
          </button>
        )}
      </div>

      {selecionada && (
        <ol className="divide-y divide-slate-100 border-t border-slate-100">
          <li className="flex items-center gap-3 bg-slate-50 px-4 py-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white">
              P
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">Origem — empresa demo</p>
              <p className="text-xs text-slate-500">
                {ORIGEM_DEMO.lat.toFixed(4)}, {ORIGEM_DEMO.lon.toFixed(4)}
              </p>
            </div>
          </li>
          {rota.paradas.map((parada) => (
            <li key={parada.pedidoId} className="flex items-center gap-3 px-4 py-2.5">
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
              <div className="flex shrink-0 flex-col items-end gap-1">
                <PedidoStatusBadge status={parada.status} />
                <span className="text-[11px] text-slate-400">ETA {parada.etaMin} min</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function PlanejarRotaModal({
  open,
  onClose,
  onPlanejado,
}: {
  open: boolean;
  onClose: () => void;
  onPlanejado: (resultado: PlanejarLoteResultado) => void;
}) {
  const { pedidos } = usePedidos();
  const { entregadores } = useEntregadores();
  const [pedidoIds, setPedidoIds] = useState<ReadonlySet<string>>(new Set());
  const [entregadorIds, setEntregadorIds] = useState<ReadonlySet<string>>(new Set());
  const mutation = usePlanejarRotas();

  // só entra no planejamento: status 'criado' E coordenada preenchida
  const criados = pedidos.filter((p) => p.status === 'criado');
  const semCoordenada = criados.filter((p) => p.lat == null || p.lon == null);
  const planejaveis = criados.filter((p) => p.lat != null && p.lon != null);
  const disponiveis = entregadores.filter((e) => e.status === 'disponivel');

  const valido = pedidoIds.size >= 1 && entregadorIds.size >= 1;

  function toggleSelecao(set: ReadonlySet<string>, id: string): Set<string> {
    const proximo = new Set(set);
    if (proximo.has(id)) proximo.delete(id);
    else proximo.add(id);
    return proximo;
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valido || mutation.isPending) return;
    mutation.mutate(
      { entregadorIds: [...entregadorIds], pedidoIds: [...pedidoIds] },
      {
        onSuccess: (resultado) => {
          setPedidoIds(new Set());
          setEntregadorIds(new Set());
          onPlanejado(resultado);
        },
      },
    );
  }

  const secaoTitulo = 'mb-1.5 block text-sm font-medium text-slate-700';
  const lista =
    'max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg ring-1 ring-slate-200';

  return (
    <Modal open={open} title="Planejar rota" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
          <div>
            <label className={secaoTitulo}>
              Pedidos{' '}
              <span className="font-normal text-slate-400">
                · {pedidoIds.size} de {planejaveis.length} selecionado(s)
              </span>
            </label>
            {semCoordenada.length > 0 && (
              <p className="mb-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-500/30">
                <IconAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {semCoordenada.length} pedido(s) criado(s) <strong>sem coordenada</strong> ficam de
                  fora: {semCoordenada.map((p) => p.clienteNome).join(', ')}.
                </span>
              </p>
            )}
            {planejaveis.length === 0 ? (
              <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-400 ring-1 ring-slate-200">
                Nenhum pedido criado com coordenada — confirme o endereço no mapa ao cadastrar.
              </p>
            ) : (
              <ul className={lista}>
                {planejaveis.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 hover:bg-teal-50/60">
                      <input
                        type="checkbox"
                        checked={pedidoIds.has(p.id)}
                        onChange={() => setPedidoIds((s) => toggleSelecao(s, p.id))}
                        className="mt-0.5 h-4 w-4 accent-teal-600"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-800">
                          {p.clienteNome}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {p.enderecoTexto}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label className={secaoTitulo}>
              Entregadores disponíveis{' '}
              <span className="font-normal text-slate-400">
                · {entregadorIds.size} selecionado(s)
              </span>
            </label>
            {disponiveis.length === 0 ? (
              <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-400 ring-1 ring-slate-200">
                Nenhum entregador disponível no momento.
              </p>
            ) : (
              <ul className={lista}>
                {disponiveis.map((e) => (
                  <li key={e.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-teal-50/60">
                      <input
                        type="checkbox"
                        checked={entregadorIds.has(e.id)}
                        onChange={() => setEntregadorIds((s) => toggleSelecao(s, e.id))}
                        className="h-4 w-4 accent-teal-600"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
                        {e.nome}
                      </span>
                      <VeiculoBadge veiculo={e.veiculo} />
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1.5 text-xs text-slate-400">
              {entregadorIds.size <= 1
                ? '1 entregador = rota única (POST /rotas/planejar).'
                : '2+ entregadores = distribuição em lote (POST /rotas/planejar-lote).'}
            </p>
          </div>
        </div>

        {mutation.isError && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Não foi possível planejar a rota.'}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!valido || mutation.isPending}
            className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {mutation.isPending ? 'Planejando…' : 'Planejar rota'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function RotasPage() {
  const [data, setData] = useState(hojeISO);
  const { rotas, offline } = useRotas(data);
  const excluirRota = useExcluirRota();
  const [rotaSelecionadaId, setRotaSelecionadaId] = useState<string | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [sucesso, setSucesso] = useState<string | null>(null);

  const rotaSelecionada = rotas.find((r) => r.id === rotaSelecionadaId) ?? rotas[0];

  function onPlanejado(resultado: PlanejarLoteResultado) {
    const duracaoTotal = resultado.rotas.reduce((acc, r) => acc + r.duracaoMin, 0);
    const partes = [
      `${resultado.rotas.length} rota${resultado.rotas.length === 1 ? '' : 's'} planejada${resultado.rotas.length === 1 ? '' : 's'}`,
      `duração total estimada de ${duracaoTotal} min`,
    ];
    if (resultado.ignorados.length > 0) {
      partes.push(`${resultado.ignorados.length} pedido(s) ignorado(s)`);
    }
    setSucesso(partes.join(' · '));
    setModalAberto(false);
    setRotaSelecionadaId(null); // re-seleciona a primeira rota (fresca) da lista
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Rotas</h1>
          <p className="text-sm text-slate-500">
            Planeje e acompanhe as rotas do dia — paradas na ordem otimizada.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalAberto(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
        >
          <IconRotas className="h-4 w-4" />
          Planejar rota
        </button>
      </div>

      <OfflineNotice show={offline} />

      {excluirRota.isError && (
        <div className="flex items-start justify-between gap-3 rounded-lg bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
          <span className="flex items-start gap-2.5">
            <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">Erro ao excluir rota</strong> —{' '}
              {excluirRota.error instanceof Error
                ? excluirRota.error.message
                : 'tente novamente.'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => excluirRota.reset()}
            className="rounded-md p-1 text-rose-600 hover:bg-rose-100"
            aria-label="Fechar aviso"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>
      )}

      {sucesso && (
        <div className="flex items-start justify-between gap-3 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 ring-1 ring-inset ring-emerald-500/30">
          <span className="flex items-start gap-2.5">
            <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">Rotas planejadas</strong> — {sucesso}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSucesso(null)}
            className="rounded-md p-1 text-emerald-600 hover:bg-emerald-100"
            aria-label="Fechar aviso"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[360px_1fr]">
        {/* painel esquerdo: dia + rotas */}
        <aside className="space-y-3">
          <div className="rounded-xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
            <label htmlFor="rota-data" className="text-xs font-medium text-slate-500">
              Dia
            </label>
            <input
              id="rota-data"
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value || hojeISO())}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>

          {rotas.map((rota) => (
            <CardRota
              key={rota.id}
              rota={rota}
              selecionada={rotaSelecionada?.id === rota.id}
              onSelect={() => setRotaSelecionadaId(rota.id)}
              onExcluir={() => excluirRota.mutate(rota.id)}
            />
          ))}

          {rotas.length === 0 && (
            <div className="rounded-xl bg-white px-4 py-6 text-center text-sm text-slate-400 shadow-sm ring-1 ring-slate-200">
              Nenhuma rota para {formatarDataISO(data)}.
            </div>
          )}
        </aside>

        {/* mapa da rota selecionada */}
        {rotaSelecionada ? (
          <div className="overflow-hidden rounded-xl shadow-sm ring-1 ring-slate-200">
            <MapaRota rota={rotaSelecionada} />
          </div>
        ) : (
          <div className="flex h-96 flex-col items-center justify-center gap-3 rounded-xl bg-white px-4 text-center shadow-sm ring-1 ring-slate-200 lg:h-[560px]">
            <IconRotas className="h-8 w-8 text-slate-300" />
            <p className="text-sm text-slate-500">
              Nenhuma rota para {formatarDataISO(data)} — planeje a primeira.
            </p>
            <button
              type="button"
              onClick={() => setModalAberto(true)}
              className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
            >
              Planejar rota
            </button>
          </div>
        )}
      </div>

      <PlanejarRotaModal
        open={modalAberto}
        onClose={() => setModalAberto(false)}
        onPlanejado={onPlanejado}
      />
    </div>
  );
}
