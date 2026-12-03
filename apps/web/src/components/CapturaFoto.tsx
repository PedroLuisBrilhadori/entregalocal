import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, EMPRESA_DEMO_ID } from '../api/client';
import { capturaApi } from '../api/captura';
import { useSessao } from '../api/auth';
import type { CapturaConfirmarResultado } from '../api/types';
import { IconAlert, IconCamera, IconCheck } from './icons';

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30';

/** Photo draft being edited — same parser fields, coordinates cleared when
 *  address changes (map search restores). */
interface RascunhoEditavel {
  id: number;
  nome: string;
  endereco: string;
  lat: number | null;
  lon: number | null;
}

/**
 * Batch photo capture (heart of driver mode — store also uses it in
 * "Add by photo" on orders page): photographs order slip → OCR + parser in
 * API → EDITABLE drafts (name, address, coordinate) → one click creates
 * orders and builds the driver's own route.
 */
export function CapturaFoto() {
  const queryClient = useQueryClient();
  const { usuario, empresa } = useSessao();
  const empresaId = empresa?.id ?? EMPRESA_DEMO_ID;

  const [rascunhos, setRascunhos] = useState<RascunhoEditavel[]>([]);
  const [textoOcr, setTextoOcr] = useState<string | null>(null);
  const [buscandoId, setBuscandoId] = useState<number | null>(null);
  const [erroBusca, setErroBusca] = useState<{ id: number; mensagem: string } | null>(null);

  const ocrStatus = useQuery({
    queryKey: ['captura', 'status'],
    queryFn: capturaApi.captura.status,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const ocrDesligado = ocrStatus.data?.ocr === false;

  const foto = useMutation({
    mutationFn: (imagemBase64: string) => capturaApi.captura.foto(imagemBase64),
    onSuccess: (res) => {
      setTextoOcr(res.textoOcr);
      setRascunhos(
        res.rascunhos.map((r, i) => ({
          id: i,
          nome: r.nome ?? '',
          endereco: r.endereco,
          lat: r.lat,
          lon: r.lon,
        })),
      );
      setErroBusca(null);
    },
  });

  const confirmar = useMutation({
    mutationFn: async (): Promise<CapturaConfirmarResultado> => {
      // account's own driver (idempotent — creates on 1st use): who the batch
      // route is planned for
      const entregador = await capturaApi.entregadorProprio(usuario?.nome ?? 'Driver');
      return capturaApi.captura.confirmar({
        empresaId,
        rascunhos: rascunhos.map((r) => ({
          nome: r.nome.trim() === '' ? undefined : r.nome.trim(),
          endereco: r.endereco.trim(),
          lat: r.lat ?? undefined,
          lon: r.lon ?? undefined,
        })),
        planejar: true,
        entregadorId: entregador.id,
      });
    },
    onSuccess: () => {
      // orders became route; own driver may have just been created
      void queryClient.invalidateQueries({ queryKey: ['pedidos'] });
      void queryClient.invalidateQueries({ queryKey: ['rotas'] });
      void queryClient.invalidateQueries({ queryKey: ['entregadores'] });
      setRascunhos([]); // became orders — green banner summarizes result
      setTextoOcr(null);
    },
  });

  const validos = rascunhos.filter(
    (r) => r.endereco.trim() !== '' && r.lat != null && r.lon != null,
  );

  function aoEscolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    confirmar.reset(); // new photo: previous result banner goes away
    setRascunhos([]);
    setTextoOcr(null);
    setErroBusca(null);
    const leitor = new FileReader();
    leitor.onload = () => {
      const dataUrl = String(leitor.result ?? '');
      // API expects pure base64 — without `data:image/...;base64,` prefix
      foto.mutate(dataUrl.slice(dataUrl.indexOf(',') + 1));
    };
    leitor.readAsDataURL(arquivo);
  }

  /** Edits address: previous coordinate no longer valid — only returns with map
   *  search (reuses same proxy as order autocomplete). */
  function editarEndereco(id: number, endereco: string) {
    setRascunhos((atual) =>
      atual.map((r) => (r.id === id ? { ...r, endereco, lat: null, lon: null } : r)),
    );
  }

  async function buscarNoMapa(id: number) {
    const r = rascunhos.find((x) => x.id === id);
    if (!r || r.endereco.trim().length < 3) return;
    setBuscandoId(id);
    setErroBusca(null);
    try {
      const resultados = await api.geocoding.buscar(r.endereco.trim());
      if (resultados.length === 0) {
        setErroBusca({
          id,
          mensagem: "We couldn't find this address on the map — check street and number.",
        });
      } else {
        const melhor = resultados[0];
        setRascunhos((atual) =>
          atual.map((x) =>
            x.id === id ? { ...x, lat: melhor.lat, lon: melhor.lon } : x,
          ),
        );
      }
    } catch {
      setErroBusca({ id, mensagem: 'Search failed — check connection and try again.' });
    } finally {
      setBuscandoId(null);
    }
  }

  const criados = confirmar.data?.pedidosCriados.length ?? 0;
  const rota = confirmar.data?.rota;

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
          <IconCamera className="h-4 w-4" />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Capture by photo</h2>
          <p className="text-xs text-slate-500">
            Photograph the order slip or marketplace list — we read it and build drafts.
          </p>
        </div>
      </div>

      {ocrDesligado && (
        <p className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30">
          <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
          OCR not configured on server — photo capture is disabled.
        </p>
      )}

      <label
        className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
          ocrDesligado
            ? 'pointer-events-none border-slate-200 bg-slate-50 opacity-60'
            : foto.isPending
              ? 'border-teal-300 bg-teal-50/50'
              : 'border-slate-300 bg-slate-50 hover:border-teal-400 hover:bg-teal-50/50'
        }`}
      >
        {/* capture="environment": on mobile opens rear camera directly */}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          disabled={ocrDesligado}
          onChange={(e) => {
            aoEscolherFoto(e.target.files?.[0]);
            e.target.value = ''; // same photo again → onChange fires anyway
          }}
        />
        {foto.isPending ? (
          <span className="animate-pulse text-sm font-medium text-teal-700">reading photo...</span>
        ) : (
          <>
            <IconCamera className="h-8 w-8 text-teal-600" />
            <span className="text-sm font-semibold text-slate-800">Photograph delivery list</span>
            <span className="text-xs text-slate-500">
              On mobile the camera opens directly — then you check the addresses.
            </span>
          </>
        )}
      </label>

      {foto.isError && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
          {foto.error instanceof Error ? foto.error.message : 'Could not read photo.'}
        </p>
      )}

      {confirmar.data && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 ring-1 ring-inset ring-emerald-500/30">
          <span className="flex items-center gap-2">
            <IconCheck className="h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">
                {criados} order{criados === 1 ? '' : 's'}
              </strong>
              {rota ? ` · ${rota.duracaoMin} min route ready` : ' created'}
              {confirmar.data.ignorados > 0 &&
                ` · ${confirmar.data.ignorados} without coordinate were left out`}
            </span>
          </span>
          {rota && (
            <Link
              to="/rotas"
              className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              view route
            </Link>
          )}
        </div>
      )}

      {rascunhos.length > 0 && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium text-slate-700">
            {rascunhos.length} deliver{rascunhos.length === 1 ? 'y' : 'ies'} in photo — check before creating:
          </p>
          <ul className="space-y-3">
            {rascunhos.map((r) => (
              <li key={r.id} className="space-y-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
                <input
                  value={r.nome}
                  onChange={(e) =>
                    setRascunhos((atual) =>
                      atual.map((x) => (x.id === r.id ? { ...x, nome: e.target.value } : x)),
                    )
                  }
                  placeholder="Recipient name"
                  className={inputCls}
                />
                <div className="flex gap-2">
                  <input
                    value={r.endereco}
                    onChange={(e) => editarEndereco(r.id, e.target.value)}
                    placeholder="Street, number, neighborhood"
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => void buscarNoMapa(r.id)}
                    disabled={buscandoId === r.id || r.endereco.trim().length < 3}
                    className="shrink-0 rounded-lg bg-white px-3 text-xs font-semibold text-teal-700 ring-1 ring-slate-300 transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {buscandoId === r.id ? 'searching...' : 'search on map'}
                  </button>
                </div>
                {r.lat != null && r.lon != null ? (
                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
                    📍 {r.lat.toFixed(4)}, {r.lon.toFixed(4)}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-500/30">
                    without coordinate — edit address
                  </span>
                )}
                {erroBusca?.id === r.id && (
                  <p className="text-xs text-rose-600">{erroBusca.mensagem}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {textoOcr != null && rascunhos.length === 0 && !confirmar.data && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30">
          We read the photo, but found no deliveries in it — try a closer and sharper photo.
        </p>
      )}

      {textoOcr != null && (
        <details className="mt-3 text-xs text-slate-500">
          <summary className="cursor-pointer select-none hover:text-slate-700">view read text</summary>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-slate-600 ring-1 ring-slate-200">
            {textoOcr === '' ? '(photo had no text)' : textoOcr}
          </pre>
        </details>
      )}

      {rascunhos.length > 0 && (
        <div className="mt-4 space-y-1.5">
          <button
            type="button"
            onClick={() => confirmar.mutate()}
            disabled={validos.length === 0 || confirmar.isPending}
            className="w-full rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {confirmar.isPending ? 'Creating orders...' : 'Create orders and build route'}
          </button>
          {rascunhos.length > validos.length && (
            <p className="text-xs text-slate-400">
              {rascunhos.length - validos.length} without coordinate{' '}
              {rascunhos.length - validos.length === 1 ? 'is' : 'are'} left out of the route.
            </p>
          )}
        </div>
      )}

      {confirmar.isError && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
          {confirmar.error instanceof Error
            ? confirmar.error.message
            : 'Could not create orders.'}
        </p>
      )}
    </div>
  );
}
