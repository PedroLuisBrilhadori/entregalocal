import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { EventoEntrega } from '../../database/entities/evento-entrega.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { RotaParada } from '../../database/entities/rota-parada.entity';
import { TelemetriaPonto } from '../../database/entities/telemetria-ponto.entity';
import {
  AcompanharPedidoDto,
  PosicaoMotoboyDto,
} from './dtos/acompanhar.dto';

/**
 * Maximum age of the last telemetry point for the driver's position
 * to appear on the public link (5 min — normal batch uploads every 2–5 min,
 * docs/concepcao.md §5). Point older than that = `null` in response.
 */
export const POSICAO_MAX_IDADE_MS = 5 * 60 * 1000;

@Injectable()
export class PublicoService {
  constructor(
    @InjectRepository(Pedido)
    private readonly pedidos: Repository<Pedido>,
    @InjectRepository(EventoEntrega)
    private readonly eventos: Repository<EventoEntrega>,
    @InjectRepository(RotaParada)
    private readonly paradas: Repository<RotaParada>,
    @InjectRepository(Entregador)
    private readonly entregadores: Repository<Entregador>,
    @InjectRepository(TelemetriaPonto)
    private readonly telemetria: Repository<TelemetriaPonto>,
  ) {}

  /**
   * Minimum order state for the end-customer public link
   * (design §2). Fail-soft: without position/ETA the response proceeds normally
   * with `null` — the public page shows whatever is available.
   */
  async acompanhar(pedidoId: string): Promise<AcompanharPedidoDto> {
    const pedido = await this.pedidos.findOneBy({ id: pedidoId });
    if (!pedido) throw new NotFoundException(`order ${pedidoId} not found`);

    // runs in parallel: each piece fails soft (null) on its own
    const [atualizadoEm, paradaDeHoje, posicaoMotoboy] = await Promise.all([
      this.ultimaAtualizacao(pedidoId, pedido.createdAt),
      this.paradaNaRotaDeHoje(pedidoId),
      this.posicaoMotoboy(pedido),
    ]);

    return {
      pedidoId: pedido.id,
      clientePrimeiroNome: primeiroNome(pedido.clienteNome),
      status: pedido.status,
      atualizadoEm,
      rotaStatus: paradaDeHoje?.rota?.status ?? null,
      posicaoMotoboy,
      etaMin: paradaDeHoje?.etaMin ?? null,
    };
  }

  /** `em` of the last lifecycle event; falls back to createdAt if none. */
  private async ultimaAtualizacao(
    pedidoId: string,
    fallback: Date,
  ): Promise<string> {
    const evento = await this.eventos.findOne({
      where: { pedidoId },
      order: { em: 'DESC' },
    });
    return (evento?.em ?? fallback).toISOString();
  }

  /**
   * Order stop in TODAY'S route (the "daily backpack"). The order might have
   * stops in routes from previous days — only today's matters for ETA.
   */
  private async paradaNaRotaDeHoje(pedidoId: string): Promise<RotaParada | null> {
    const hoje = new Date().toISOString().slice(0, 10);
    const paradas = await this.paradas.find({
      where: { pedidoId },
      relations: { rota: true },
    });
    return paradas.find((p) => p.rota?.data === hoje) ?? null;
  }

  /**
   * Driver position — ONLY when all conditions apply
   * (driver privacy, design §5 / LGPD):
   *   1. pedido.status == 'a_caminho' (outside this the customer doesn't need to see);
   *   2. driver with consentimentoLocalizacao == true;
   *   3. last telemetry point less than POSICAO_MAX_IDADE_MS old.
   * Any failure → null (fail-soft, without leaking internal state).
   */
  private async posicaoMotoboy(pedido: Pedido): Promise<PosicaoMotoboyDto | null> {
    if (pedido.status !== 'a_caminho' || !pedido.entregadorId) return null;

    const entregador = await this.entregadores.findOneBy({
      id: pedido.entregadorId,
    });
    if (!entregador?.consentimentoLocalizacao) return null;

    const ponto = await this.telemetria.findOne({
      where: { entregadorId: pedido.entregadorId },
      order: { capturadoEm: 'DESC' },
    });
    if (!ponto) return null;

    const idadeMs = Date.now() - ponto.capturadoEm.getTime();
    if (idadeMs > POSICAO_MAX_IDADE_MS) return null;

    return {
      lat: ponto.lat,
      lon: ponto.lon,
      em: ponto.capturadoEm.toISOString(),
    };
  }
}

/** "Alzira Pereira Souza" → "Alzira" (minimum required by LGPD). */
export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? '';
}
