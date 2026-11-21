import { useEntregadores } from '../hooks/queries';
import { iniciais } from '../lib/format';
import { OfflineNotice } from '../components/OfflineNotice';
import { EntregadorStatusBadge, VeiculoBadge } from '../components/StatusBadge';
import { IconCheck, IconPhone } from '../components/icons';

export function EntregadoresPage() {
  const { entregadores, offline } = useEntregadores();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Entregadores</h1>
        <p className="text-sm text-slate-500">{entregadores.length} cadastrados na empresa</p>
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
    </div>
  );
}
