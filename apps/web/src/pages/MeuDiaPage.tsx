import { Link } from 'react-router';
import { useSessao } from '../api/auth';
import { hojeISO } from '../api/mock';
import type { PlanoTipo } from '../api/types';
import { ehHoje } from '../lib/format';
import { usePedidos, useRotas } from '../hooks/queries';
import { useAtivarPlano, useModoPlano } from '../hooks/useModo';
import { CapturaFoto } from '../components/CapturaFoto';
import { OfflineNotice } from '../components/OfflineNotice';
import { IconPackage, IconRotas, IconSol } from '../components/icons';

const PLANO_LABEL: Record<PlanoTipo, string> = {
  teste: 'Free trial',
  diario: 'Daily',
  semanal: 'Weekly',
  mensal: 'Monthly',
};

/** 'YYYY-MM-DDThh:mm...' → 'mm/dd/yyyy' (plan validity). */
function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return dia && mes && ano ? `${mes}/${dia}/${ano}` : iso;
}

/**
 * Driver mode home (rendered on index route when account is
 * 'motorista'): marketplace couriers open their phone, photograph the
 * batch and head out — plan, capture and day summary in a single screen.
 */
export function MeuDiaPage() {
  const { usuario } = useSessao();
  const { data: modoPlano, isError: modoOffline } = useModoPlano();
  const ativarPlano = useAtivarPlano();
  const { pedidos, offline } = usePedidos();
  const { rotas } = useRotas(hojeISO());

  const primeiroNome = usuario?.nome.split(/\s+/)[0] ?? 'Driver';
  const pedidosHoje = pedidos.filter((p) => ehHoje(p.createdAt));
  const entreguesHoje = pedidosHoje.filter((p) => p.status === 'entregue').length;
  const rotaHoje = rotas[0];
  const paradasFeitas = rotaHoje?.paradas.filter((p) => p.status === 'entregue').length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">My day</h1>
        <p className="text-sm text-slate-500">
          Good work, {primeiroNome} — photograph the batch and we'll build the rest.
        </p>
      </div>

      <OfflineNotice show={offline} />

      {/* account plan */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-5 py-4 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-2.5">
          <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
            <IconSol className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {PLANO_LABEL[modoPlano?.planoTipo ?? 'teste']}
              {modoPlano?.planoAtivo === false && (
                <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-500/30">
                  expired
                </span>
              )}
            </p>
            <p className="text-xs text-slate-500">
              {modoPlano?.planoValidoAte
                ? `valid until ${formatarData(modoPlano.planoValidoAte)}`
                : 'pilot — no expiration date'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {(['diario', 'semanal'] as const).map((tipo) => (
            <button
              key={tipo}
              type="button"
              onClick={() => ativarPlano.mutate(tipo)}
              disabled={ativarPlano.isPending}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                modoPlano?.planoTipo === tipo
                  ? 'bg-teal-600 text-white ring-teal-600'
                  : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {PLANO_LABEL[tipo]} plan
            </button>
          ))}
        </div>
      </div>

      {modoOffline && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30">
          Could not reach the server to check your plan — capture below continues to work.
        </p>
      )}

      {/* home heart: photo batch capture */}
      <CapturaFoto />

      {/* day summary */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/pedidos"
          className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-colors hover:ring-teal-300"
        >
          <div className="flex items-center gap-2.5 text-slate-500">
            <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
              <IconPackage className="h-4 w-4" />
            </span>
            <span className="text-sm font-medium">Today's orders</span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">
            {pedidosHoje.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {entreguesHoje} delivered · {pedidosHoje.length - entreguesHoje} pending
          </p>
        </Link>

        <Link
          to="/rotas"
          className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-colors hover:ring-teal-300"
        >
          <div className="flex items-center gap-2.5 text-slate-500">
            <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
              <IconRotas className="h-4 w-4" />
            </span>
            <span className="text-sm font-medium">Today's route</span>
          </div>
          {rotaHoje ? (
            <>
              <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">
                ~{rotaHoje.duracaoEstimadaMin} <span className="text-base font-medium">min</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {rotaHoje.paradas.length} stop{rotaHoje.paradas.length === 1 ? '' : 's'} ·{' '}
                {paradasFeitas} completed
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
