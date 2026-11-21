import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCriarPedido, usePedidos } from '../hooks/queries';
import { api } from '../api/client';
import type { GeocodingResultado } from '../api/types';
import { formatBRL, formatDataHora } from '../lib/format';
import { Modal } from '../components/Modal';
import { OfflineNotice } from '../components/OfflineNotice';
import { PedidoStatusBadge } from '../components/StatusBadge';
import { IconPlus } from '../components/icons';

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30';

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

export function PedidosPage() {
  const { pedidos, offline } = usePedidos();
  const [modalAberto, setModalAberto] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Pedidos</h1>
          <p className="text-sm text-slate-500">{pedidos.length} pedidos cadastrados</p>
        </div>
        <button
          type="button"
          onClick={() => setModalAberto(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
        >
          <IconPlus className="h-4 w-4" />
          Novo pedido
        </button>
      </div>

      <OfflineNotice show={offline} />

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
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pedidos.map((p) => (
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
                  <td className="px-4 py-3 text-slate-600">{p.enderecoTexto}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-800">
                    {formatBRL(p.valorCobrar)}
                  </td>
                  <td className="px-4 py-3">
                    <PedidoStatusBadge status={p.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {formatDataHora(p.createdAt)}
                  </td>
                </tr>
              ))}
              {pedidos.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Nenhum pedido cadastrado ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <NovoPedidoModal open={modalAberto} onClose={() => setModalAberto(false)} />
    </div>
  );
}
