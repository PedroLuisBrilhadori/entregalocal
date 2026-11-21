import { Fragment, useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useParams } from 'react-router';
import { IconAlert, IconCheck, IconClock, IconLogo } from '../components/icons';
import { useAcompanharPedido } from '../hooks/queries';
import type { PedidoStatus, PosicaoMotoboy } from '../api/types';

/**
 * Página pública de acompanhamento (rota /acompanhar/:pedidoId) — quem abre
 * é o CLIENTE FINAL, no celular, vindo de um link que o comércio mandou por
 * WhatsApp. Sem login, sem sidebar: standalone, mobile-first, tema claro.
 */

/** Centro de Cravinhos/SP até a posição chegar ([lon, lat] — ordem MapLibre). */
const CRAVINHOS: [number, number] = [-47.731, -21.342];

const horaFmt = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
});

function formatHora(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : horaFmt.format(d);
}

const PASSOS: { chave: PedidoStatus; label: string }[] = [
  { chave: 'criado', label: 'Criado' },
  { chave: 'atribuido', label: 'Atribuído' },
  { chave: 'coletado', label: 'Coletado' },
  { chave: 'a_caminho', label: 'A caminho' },
  { chave: 'entregue', label: 'Entregue' },
];

/** Stepper criado→entregue com o passo atual destacado ('falhou' é tratado
 *  fora, como estado vermelho). */
function Stepper({ status }: { status: PedidoStatus }) {
  const atual = PASSOS.findIndex((p) => p.chave === status);
  return (
    <div className="flex items-start">
      {PASSOS.map((passo, i) => (
        <Fragment key={passo.chave}>
          {i > 0 && (
            <span
              aria-hidden
              className={`mt-[13px] h-0.5 min-w-2 flex-1 rounded ${
                i <= atual ? 'bg-teal-500' : 'bg-slate-200'
              }`}
            />
          )}
          <div className="flex w-14 flex-col items-center gap-1.5">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${
                i < atual
                  ? 'bg-teal-500 text-white'
                  : i === atual
                    ? 'bg-teal-600 text-white ring-4 ring-teal-100'
                    : 'bg-white text-slate-400 ring-1 ring-slate-200'
              }`}
            >
              {i < atual ? <IconCheck className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span
              className={`text-center text-[10px] leading-tight sm:text-[11px] ${
                i <= atual ? 'font-medium text-slate-700' : 'text-slate-400'
              }`}
            >
              {passo.label}
            </span>
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/** Mapa com a posição ATUAL do motoboy (marker pulsante + auto-center).
 *  Sem rota desenhada de propósito: o caminho do motoboy não é exposto,
 *  só o ponto (privacidade, concepção §5). */
function MapaMotoboy({ posicao }: { posicao: PosicaoMotoboy }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const [carregado, setCarregado] = useState(false);

  // criação única do mapa base (mesmo estilo OpenFreeMap da RotasPage, sem key)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = new MapLibreMap({
      container,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: CRAVINHOS,
      zoom: 14,
    });
    map.on('load', () => setCarregado(true));
    mapRef.current = map;
    return () => {
      mapRef.current = null;
      markerRef.current = null;
      map.remove();
    };
  }, []);

  // cada posição nova (polling 10s) move o marker e re-centraliza suave
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !carregado) return;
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
  }, [posicao, carregado]);

  return (
    <div
      ref={containerRef}
      className="h-72 w-full sm:h-80"
      role="application"
      aria-label="Mapa com a posição atual do motoboy"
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
              atualizando…
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 py-6">
        {/* primeira carga: carregando ou erro amigável (a página não quebra) */}
        {!dados ? (
          isError ? (
            <div className="rounded-xl bg-white px-4 py-10 text-center shadow-sm ring-1 ring-slate-200">
              {error instanceof Error && error.message.includes('404') ? (
                <>
                  <p className="font-semibold text-slate-800">Pedido não encontrado</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Confira o link que você recebeu da loja.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-800">
                    Não conseguimos atualizar agora
                  </p>
                  <p className="mt-1 text-sm text-slate-500">tentando de novo…</p>
                </>
              )}
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center">
              <span className="text-sm text-slate-400">Carregando seu pedido…</span>
            </div>
          )
        ) : (
          <>
            {/* refetch falhou mas temos dados: mantém a tela antiga + aviso */}
            {isError && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30"
              >
                <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                não conseguimos atualizar agora, tentando de novo…
              </div>
            )}

            <div>
              <h1 className="text-xl font-semibold tracking-tight">
                Olá, {dados.clientePrimeiroNome}
              </h1>
              <p className="text-sm text-slate-500">
                Acompanhe seu pedido em tempo real
              </p>
            </div>

            {dados.status === 'falhou' ? (
              <div className="flex items-start gap-3 rounded-xl bg-rose-50 px-4 py-4 ring-1 ring-inset ring-rose-500/30">
                <IconAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div>
                  <p className="font-semibold text-rose-800">Entrega não concluída</p>
                  <p className="mt-0.5 text-sm text-rose-700">
                    Esta entrega não foi concluída. Fale com a loja para combinar a
                    nova entrega.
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
                      <p className="text-sm font-medium text-emerald-100">uhu!</p>
                      <p className="text-lg font-bold leading-tight">Pedido entregue</p>
                    </div>
                  </div>
                ) : (
                  dados.etaMin != null && (
                    <div className="flex items-center gap-4 rounded-xl bg-teal-600 px-5 py-4 text-white shadow-sm">
                      <IconClock className="h-8 w-8 shrink-0 opacity-80" />
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-100">
                          previsão de chegada
                        </p>
                        <p className="text-2xl font-bold leading-tight">
                          em ~{dados.etaMin} min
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
                      Seu pedido saiu para entrega — o mapa aparece em instantes
                    </div>
                  )
                )}
              </>
            )}

            <p className="pt-1 text-center text-xs text-slate-400">
              atualizado às {formatHora(dados.atualizadoEm)} · atualiza
              automaticamente
            </p>
          </>
        )}
      </main>

      <footer className="mx-auto w-full max-w-xl px-4 pb-6 text-center text-xs text-slate-400">
        entregalocal · piloto Cravinhos/SP
      </footer>
    </div>
  );
}
