import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCriarPedido, usePedidos } from '../hooks/queries';
import { api } from '../api/client';
import type { GeocodingResultado, Pedido, PedidoStatus } from '../api/types';
import { formatBRL, formatDataHora } from '../lib/format';
import { CapturaFoto } from '../components/CapturaFoto';
import { Modal } from '../components/Modal';
import { OfflineNotice } from '../components/OfflineNotice';
import { PedidoStatusBadge } from '../components/StatusBadge';
import { IconCamera, IconCheck, IconLink, IconPlus } from '../components/icons';

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30';

/** Copia o link público de acompanhamento — é assim que o comércio manda o
 *  link pro cliente (WhatsApp). navigator.clipboard com fallback silencioso
 *  (execCommand) p/ contextos sem a API; falha nunca alerta nada. */
function copiarLinkAcompanhamento(pedidoId: string): Promise<boolean> {
  const url = `${window.location.origin}/acompanhar/${pedidoId}`;
  const fallback = (): boolean => {
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  };
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(url)
      .then(() => true)
      .catch(() => fallback());
  }
  return Promise.resolve(fallback());
}

/**
 * Autocomplete de endereço: digita → debounce 400ms → GET /geocoding/buscar
 * (proxy Nominatim com cache de 30d na API). Ao selecionar uma sugestão,
 * o pedido já nasce com lat/lon — requisito para entrar na roteirização.
 */
function EnderecoAutocomplete({
  value,
  onChange,
  onCoords,
  coords,
}: {
  value: string;
  onChange: (v: string) => void;
  onCoords: (c: GeocodingResultado | null) => void;
  coords: GeocodingResultado | null;
}) {
  const [foco, setFoco] = useState(false);
  const { data, isFetching } = useQuery({
    queryKey: ['geocoding', value],
    queryFn: () => api.geocoding.buscar(value),
    enabled: foco && value.trim().length >= 3,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const sugestoes = foco && !coords ? (data ?? []) : [];

  return (
    <div className="relative">
      <input
        id="np-endereco"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          onCoords(null); // texto mudou: coordenada anterior não vale mais
        }}
        onFocus={() => setFoco(true)}
        onBlur={() => setTimeout(() => setFoco(false), 150)}
        placeholder="Rua, número, bairro (ex.: Rua Tiradentes, 100)"
        className={inputCls}
        required
      />
      {coords && (
        <span className="absolute right-3 top-2.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
          📍 {coords.lat.toFixed(4)}, {coords.lon.toFixed(4)}
        </span>
      )}
      {isFetching && (
        <span className="absolute right-3 top-2.5 text-xs text-slate-400">buscando…</span>
      )}
      {sugestoes.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-lg bg-white py-1 shadow-lg ring-1 ring-slate-200">
          {sugestoes.map((s) => (
            <li key={`${s.lat}-${s.lon}-${s.label}`}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-teal-50"
                onMouseDown={(e) => {
                  e.preventDefault(); // não perder foco antes de selecionar
                  onChange(s.label);
                  onCoords(s);
                }}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NovoPedidoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [clienteNome, setClienteNome] = useState('');
  const [clienteTelefone, setClienteTelefone] = useState('');
  const [enderecoTexto, setEnderecoTexto] = useState('');
  const [coords, setCoords] = useState<GeocodingResultado | null>(null);
  const [valorCobrar, setValorCobrar] = useState('');
  const [obs, setObs] = useState('');
  const mutation = useCriarPedido();

  const valido = clienteNome.trim() !== '' && clienteTelefone.trim() !== '' && enderecoTexto.trim() !== '';

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valido || mutation.isPending) return;
    mutation.mutate(
      {
        clienteNome: clienteNome.trim(),
        clienteTelefone: clienteTelefone.trim(),
        enderecoTexto: enderecoTexto.trim(),
        lat: coords?.lat,
        lon: coords?.lon,
        valorCobrar: valorCobrar.trim() === '' ? undefined : Number(valorCobrar),
        obs: obs.trim() === '' ? undefined : obs.trim(),
      },
      {
        onSuccess: () => {
          setClienteNome('');
          setClienteTelefone('');
          setEnderecoTexto('');
          setCoords(null);
          setValorCobrar('');
          setObs('');
          onClose();
        },
      },
    );
  }

  return (
    <Modal open={open} title="Novo pedido" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="np-nome" className="mb-1 block text-sm font-medium text-slate-700">
            Cliente <span className="text-rose-500">*</span>
          </label>
          <input
            id="np-nome"
            value={clienteNome}
            onChange={(e) => setClienteNome(e.target.value)}
            placeholder="Nome de quem vai receber"
            className={inputCls}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="np-tel" className="mb-1 block text-sm font-medium text-slate-700">
              Telefone <span className="text-rose-500">*</span>
            </label>
            <input
              id="np-tel"
              type="tel"
              value={clienteTelefone}
              onChange={(e) => setClienteTelefone(e.target.value)}
              placeholder="(16) 99999-0000"
              className={inputCls}
              required
            />
          </div>
          <div>
            <label htmlFor="np-valor" className="mb-1 block text-sm font-medium text-slate-700">
              Valor a cobrar
            </label>
            <input
              id="np-valor"
              type="number"
              min={0}
              step="0.01"
              value={valorCobrar}
              onChange={(e) => setValorCobrar(e.target.value)}
              placeholder="0,00"
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label htmlFor="np-endereco" className="mb-1 block text-sm font-medium text-slate-700">
            Endereço <span className="text-rose-500">*</span>{' '}
            <span className="font-normal text-slate-400">
              (selecione uma sugestão p/ o pedido já nascer no mapa)
            </span>
          </label>
          <EnderecoAutocomplete
            value={enderecoTexto}
            onChange={setEnderecoTexto}
            onCoords={setCoords}
            coords={coords}
          />
        </div>

        <div>
          <label htmlFor="np-obs" className="mb-1 block text-sm font-medium text-slate-700">
            Observações
          </label>
          <textarea
            id="np-obs"
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            placeholder="Ex.: troco para R$ 50, portaria dos fundos..."
            rows={2}
            className={`${inputCls} resize-none`}
          />
        </div>

        {mutation.isError && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Não foi possível criar o pedido.'}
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
            {mutation.isPending ? 'Salvando…' : 'Criar pedido'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const STATUS_FILTRO: Array<{ valor: PedidoStatus | 'todos'; label: string }> = [
  { valor: 'todos', label: 'Todos' },
  { valor: 'criado', label: 'Criados' },
  { valor: 'atribuido', label: 'Atribuídos' },
  { valor: 'coletado', label: 'Coletados' },
  { valor: 'a_caminho', label: 'A caminho' },
  { valor: 'entregue', label: 'Entregues' },
  { valor: 'falhou', label: 'Falharam' },
];

export function PedidosPage() {
  const { pedidos, offline } = usePedidos();
  const [modalAberto, setModalAberto] = useState(false);
  const [modalFotoAberto, setModalFotoAberto] = useState(false);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<PedidoStatus | 'todos'>('todos');

  const contagem = (s: PedidoStatus | 'todos') =>
    s === 'todos' ? pedidos.length : pedidos.filter((p) => p.status === s).length;
  const visiveis = filtro === 'todos' ? pedidos : pedidos.filter((p) => p.status === filtro);

  function aoCopiarLink(pedido: Pedido) {
    void copiarLinkAcompanhamento(pedido.id).then((ok) => {
      if (!ok) return; // falha silenciosa — sem alert
      setCopiadoId(pedido.id);
      setTimeout(
        () => setCopiadoId((atual) => (atual === pedido.id ? null : atual)),
        2000,
      );
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Pedidos</h1>
          <p className="text-sm text-slate-500">{pedidos.length} pedidos cadastrados</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setModalFotoAberto(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-teal-700 shadow-sm ring-1 ring-slate-200 transition-colors hover:bg-teal-50"
          >
            <IconCamera className="h-4 w-4" />
            Adicionar por foto
          </button>
          <button
            type="button"
            onClick={() => setModalAberto(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
          >
            <IconPlus className="h-4 w-4" />
            Novo pedido
          </button>
        </div>
      </div>

      <OfflineNotice show={offline} />

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTRO.map((f) => {
          const n = contagem(f.valor);
          const ativo = filtro === f.valor;
          return (
            <button
              key={f.valor}
              type="button"
              onClick={() => setFiltro(f.valor)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                ativo
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  ativo ? 'bg-white/20' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {n}
              </span>
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3">Endereço</th>
                <th className="px-4 py-3">Valor a cobrar</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Criado</th>
                <th className="px-4 py-3">Acompanhamento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiveis.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium text-slate-800">
                    {p.clienteNome}
                    {p.obs && (
                      <span className="block max-w-56 truncate text-xs font-normal text-slate-400" title={p.obs}>
                        {p.obs}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">{p.clienteTelefone}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {p.enderecoTexto}
                    {p.lat != null && p.lon != null && (
                      <span
                        className="ml-1.5 inline-flex items-center rounded bg-emerald-50 px-1 py-0.5 align-middle text-[10px] font-semibold text-emerald-700"
                        title="Endereço georreferenciado — elegível à roteirização"
                      >
                        📍 no mapa
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-800">
                    {formatBRL(p.valorCobrar)}
                  </td>
                  <td className="px-4 py-3">
                    <PedidoStatusBadge status={p.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {formatDataHora(p.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <button
                      type="button"
                      onClick={() => aoCopiarLink(p)}
                      title={`Copiar link de acompanhamento de ${p.clienteNome} (mandar pro cliente por WhatsApp)`}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-teal-50 hover:text-teal-700"
                    >
                      {copiadoId === p.id ? (
                        <>
                          <IconCheck className="h-3.5 w-3.5 text-emerald-600" />
                          copiado!
                        </>
                      ) : (
                        <>
                          <IconLink className="h-3.5 w-3.5" />
                          copiar link
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
              {visiveis.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    {pedidos.length === 0
                      ? 'Nenhum pedido cadastrado ainda.'
                      : 'Nenhum pedido com esse filtro.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <NovoPedidoModal open={modalAberto} onClose={() => setModalAberto(false)} />

      {/* Mesmo CapturaFoto do motorista — a loja também prefere fotografar a
          comanda a digitar pedido por pedido. */}
      <Modal
        open={modalFotoAberto}
        title="Adicionar pedidos por foto"
        onClose={() => setModalFotoAberto(false)}
      >
        <CapturaFoto />
      </Modal>
    </div>
  );
}
