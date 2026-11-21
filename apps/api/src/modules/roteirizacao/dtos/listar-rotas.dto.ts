import { IsOptional, Matches } from 'class-validator';
import type { ParadaStatus } from '../../../database/entities/rota-parada.entity';
import type { Rota, RotaStatus } from '../../../database/entities/rota.entity';

export class ListarRotasQueryDto {
  /** dia das rotas (default: hoje) */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'data deve estar no formato YYYY-MM-DD',
  })
  data?: string;
}

export class RotaParadaDto {
  ordem!: number;
  pedidoId!: string;
  clienteNome!: string;
  enderecoTexto!: string;
  lat!: number | null;
  lon!: number | null;
  status!: ParadaStatus;
  etaMin!: number | null;
}

export class RotaDto {
  id!: string;
  data!: string;
  status!: RotaStatus;
  entregadorId!: string;
  entregadorNome!: string;
  paradas!: RotaParadaDto[];
  /** maior ETA das paradas + retorno à matriz (jornada completa) */
  duracaoEstimadaMin!: number;
  /** só a perna final: última parada → matriz */
  retornoMin!: number | null;
}

export function toRotaDto(r: Rota): RotaDto {
  const paradas = (r.paradas ?? [])
    .slice()
    .sort((a, b) => a.ordem - b.ordem)
    .map((p) => ({
      ordem: p.ordem,
      pedidoId: p.pedidoId,
      clienteNome: p.pedido?.clienteNome ?? '',
      enderecoTexto: p.pedido?.enderecoTexto ?? '',
      lat: p.pedido?.lat ?? null,
      lon: p.pedido?.lon ?? null,
      status: p.status,
      etaMin: p.etaMin ?? null,
    }));
  return {
    id: r.id,
    data: r.data, // coluna `date` do postgres já volta como 'YYYY-MM-DD'
    status: r.status,
    entregadorId: r.entregadorId,
    entregadorNome: r.entregador?.nome ?? '',
    paradas,
    duracaoEstimadaMin:
      paradas.reduce((m, p) => Math.max(m, p.etaMin ?? 0), 0) +
      (r.retornoMin ?? 0),
    retornoMin: r.retornoMin ?? null,
  };
}
