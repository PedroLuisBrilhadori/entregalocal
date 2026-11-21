import { useState, type FormEvent } from 'react';
import { useCriarEntregador, useEntregadores } from '../hooks/queries';
import { iniciais } from '../lib/format';
import type { EntregadorVeiculo } from '../api/types';
import { Modal } from '../components/Modal';
import { OfflineNotice } from '../components/OfflineNotice';
import { EntregadorStatusBadge, VeiculoBadge } from '../components/StatusBadge';
import { IconCheck, IconPhone, IconPlus } from '../components/icons';

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30';

const VEICULOS: Array<{ valor: EntregadorVeiculo; label: string }> = [
  { valor: 'moto', label: 'Moto' },
  { valor: 'bicicleta', label: 'Bicicleta' },
  { valor: 'carro', label: 'Carro' },
];

function NovoEntregadorModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [veiculo, setVeiculo] = useState<EntregadorVeiculo>('moto');
  const mutation = useCriarEntregador();

  const valido = nome.trim() !== '' && telefone.trim() !== '';

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valido || mutation.isPending) return;
    mutation.mutate(
      { nome: nome.trim(), telefone: telefone.trim(), veiculo },
      {
        onSuccess: () => {
          setNome('');
          setTelefone('');
          setVeiculo('moto');
          onClose();
        },
      },
    );
  }

  return (
    <Modal open={open} title="Novo entregador" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="ne-nome" className="mb-1 block text-sm font-medium text-slate-700">
            Nome <span className="text-rose-500">*</span>
          </label>
          <input
            id="ne-nome"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome do entregador"
            className={inputCls}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ne-tel" className="mb-1 block text-sm font-medium text-slate-700">
              Telefone <span className="text-rose-500">*</span>
            </label>
            <input
              id="ne-tel"
              type="tel"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="(16) 99999-0000"
              className={inputCls}
              required
            />
          </div>
          <div>
            <label htmlFor="ne-veiculo" className="mb-1 block text-sm font-medium text-slate-700">
              Veículo
            </label>
            <select
              id="ne-veiculo"
              value={veiculo}
              onChange={(e) => setVeiculo(e.target.value as EntregadorVeiculo)}
              className={inputCls}
            >
              {VEICULOS.map((v) => (
                <option key={v.valor} value={v.valor}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {mutation.isError && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Não foi possível criar o entregador.'}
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
            {mutation.isPending ? 'Salvando…' : 'Criar entregador'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EntregadoresPage() {
  const { entregadores, offline } = useEntregadores();
  const [modalAberto, setModalAberto] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Entregadores</h1>
          <p className="text-sm text-slate-500">{entregadores.length} cadastrados na empresa</p>
        </div>
        <button
          type="button"
          onClick={() => setModalAberto(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
        >
          <IconPlus className="h-4 w-4" />
          Novo entregador
        </button>
      </div>

      <OfflineNotice show={offline} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {entregadores.map((e) => (
          <div key={e.id} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-teal-50 text-sm font-bold text-teal-700">
                  {iniciais(e.nome)}
                </span>
                <div>
                  <p className="font-semibold text-slate-900">{e.nome}</p>
                  <div className="mt-1">
                    <VeiculoBadge veiculo={e.veiculo} />
                  </div>
                </div>
              </div>
              <EntregadorStatusBadge status={e.status} />
            </div>

            <a
              href={`tel:${e.telefone.replace(/\D/g, '')}`}
              className="mt-4 inline-flex items-center gap-2 text-sm text-slate-600 hover:text-teal-700"
            >
              <IconPhone className="h-4 w-4" />
              {e.telefone}
            </a>

            <div className="mt-4 border-t border-slate-100 pt-3">
              {e.consentimentoLocalizacao ? (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <IconCheck className="h-3.5 w-3.5" />
                  Consentiu compartilhar localização
                </p>
              ) : (
                <p className="text-xs font-medium text-slate-400">
                  Sem consentimento de localização
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      <p className="text-xs text-slate-400">
        Localização é dado sensível (LGPD): o compartilhamento em tempo real exige consentimento
        explícito do entregador e a retenção do trajeto bruto é curta.
      </p>

      <NovoEntregadorModal open={modalAberto} onClose={() => setModalAberto(false)} />
    </div>
  );
}
