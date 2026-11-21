import type { EntregadorStatus, EntregadorVeiculo, PedidoStatus, RotaStatus } from '../api/types';

const PEDIDO: Record<PedidoStatus, { label: string; cls: string }> = {
  criado: { label: 'criado', cls: 'bg-slate-100 text-slate-700 ring-slate-500/20' },
  atribuido: { label: 'atribuído', cls: 'bg-indigo-50 text-indigo-700 ring-indigo-500/20' },
  coletado: { label: 'coletado', cls: 'bg-amber-50 text-amber-800 ring-amber-500/30' },
  a_caminho: { label: 'a caminho', cls: 'bg-sky-50 text-sky-700 ring-sky-500/20' },
  entregue: { label: 'entregue', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-500/20' },
  falhou: { label: 'falhou', cls: 'bg-rose-50 text-rose-700 ring-rose-500/20' },
};

const ENTREGADOR: Record<EntregadorStatus, { label: string; cls: string; dot: string }> = {
  offline: { label: 'offline', cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' },
  disponivel: { label: 'disponível', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-500/20', dot: 'bg-emerald-500' },
  em_rota: { label: 'em rota', cls: 'bg-sky-50 text-sky-700 ring-sky-500/20', dot: 'bg-sky-500' },
};

const VEICULO: Record<EntregadorVeiculo, string> = {
  moto: 'Moto',
  bicicleta: 'Bicicleta',
  carro: 'Carro',
};

const ROTA: Record<RotaStatus, { label: string; cls: string; dot: string }> = {
  planejada: { label: 'planejada', cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' },
  em_andamento: { label: 'em andamento', cls: 'bg-sky-50 text-sky-700 ring-sky-500/20', dot: 'bg-sky-500' },
  concluida: { label: 'concluída', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-500/20', dot: 'bg-emerald-500' },
};

function Badge({ label, cls, dot }: { label: string; cls: string; dot?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />}
      {label}
    </span>
  );
}

export function PedidoStatusBadge({ status }: { status: PedidoStatus }) {
  // fallback: status desconhecido nunca pode derrubar a página inteira
  const cfg = PEDIDO[status] ?? { label: status, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20' };
  return <Badge label={cfg.label} cls={cfg.cls} />;
}

export function EntregadorStatusBadge({ status }: { status: EntregadorStatus }) {
  const cfg = ENTREGADOR[status] ?? { label: status, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' };
  return <Badge label={cfg.label} cls={cfg.cls} dot={cfg.dot} />;
}

export function RotaStatusBadge({ status }: { status: RotaStatus }) {
  const cfg = ROTA[status] ?? { label: status, cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' };
  return <Badge label={cfg.label} cls={cfg.cls} dot={cfg.dot} />;
}

export function VeiculoBadge({ veiculo }: { veiculo: EntregadorVeiculo }) {
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      {VEICULO[veiculo] ?? veiculo}
    </span>
  );
}
