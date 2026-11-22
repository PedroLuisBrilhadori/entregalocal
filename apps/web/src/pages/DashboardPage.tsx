import type { ComponentType } from 'react';
import { useEntregadores, usePedidos } from '../hooks/queries';
import { MOCK_TEMPO_MEDIO_MIN, mockBaterias } from '../api/mock';
import { ehHoje } from '../lib/format';
import { EscolhaModo } from '../components/EscolhaModo';
import { OfflineNotice } from '../components/OfflineNotice';
import { PedidoStatusBadge } from '../components/StatusBadge';
import { IconBattery, IconClock, IconPackage, IconRotas } from '../components/icons';

interface StatCardProps {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
}

function StatCard({ icon: Icon, label, value, sub }: StatCardProps) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center gap-2.5 text-slate-500">
        <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
          <Icon className="h-4 w-4" />
        </span>
        <span className="text-sm font-medium">{label}</span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{sub}</p>
    </div>
  );
}

export function DashboardPage() {
  const { pedidos, offline } = usePedidos();
  const { entregadores } = useEntregadores();

  const pedidosHoje = pedidos.filter((p) => ehHoje(p.createdAt));
  const entreguesHoje = pedidosHoje.filter((p) => p.status === 'entregue').length;
  const emRota = pedidos.filter((p) =>
    ['atribuido', 'coletado', 'a_caminho'].includes(p.status),
  ).length;
  const motoboysEmRota = entregadores.filter((e) => e.status === 'em_rota').length;
  const bateriaMedia = Math.round(
    mockBaterias.reduce((acc, b) => acc + b.nivelBateria, 0) / mockBaterias.length,
  );

  const ultimos = [...pedidos]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* 1 pergunta, 1 vez: loja × motorista — banner discreto, some ao responder */}
      <EscolhaModo />

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Visão geral</h1>
        <p className="text-sm text-slate-500">Resumo do dia de hoje na Padaria Pão Quente.</p>
      </div>

      <OfflineNotice show={offline} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={IconPackage}
          label="Entregas hoje"
          value={String(pedidosHoje.length)}
          sub={`${entreguesHoje} entregues · ${pedidosHoje.length - entreguesHoje} em aberto`}
        />
        <StatCard
          icon={IconRotas}
          label="Motoboys em rota"
          value={String(motoboysEmRota)}
          sub={`${emRota} pedido${emRota === 1 ? '' : 's'} em andamento`}
        />
        <StatCard
          icon={IconClock}
          label="Tempo médio"
          value={`${MOCK_TEMPO_MEDIO_MIN} min`}
          sub="por entrega (dados de demonstração)"
        />
        <StatCard
          icon={IconBattery}
          label="Bateria média"
          value={`${bateriaMedia}%`}
          sub={`${entregadores.length} entregadores cadastrados`}
        />
      </div>

      <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Últimos pedidos</h2>
          <span className="text-xs text-slate-500">{pedidos.length} no total</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {ultimos.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">{p.clienteNome}</p>
                <p className="truncate text-xs text-slate-500">{p.enderecoTexto}</p>
              </div>
              <PedidoStatusBadge status={p.status} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
