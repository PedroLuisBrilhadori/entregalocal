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
 * Idade máxima do último ponto de telemetria para a posição do motoboy
 * aparecer no link público (5 min — o batch normal sobe a cada 2–5 min,
 * docs/concepcao.md §5). Ponto mais velho que isso = `null` na resposta.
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
   * Estado mínimo do pedido para o link público do cliente final
   * (concepção §2). Fail-soft: sem posição/ETA a resposta segue normal
   * com `null` — a página pública mostra o que tiver.
   */
  async acompanhar(pedidoId: string): Promise<AcompanharPedidoDto> {
    const pedido = await this.pedidos.findOneBy({ id: pedidoId });
    if (!pedido) throw new NotFoundException(`pedido ${pedidoId} não encontrado`);

    // roda em paralelo: cada peça falha mole (null) por conta própria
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

  /** `em` do último evento do ciclo de vida; cai no createdAt se não houver. */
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
   * Parada do pedido na rota de HOJE (a "mochila do dia"). O pedido pode ter
   * paradas em rotas de dias anteriores — só a de hoje interessa para ETA.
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
   * Posição do motoboy — SOMENTE quando todas as condições valem
   * (privacidade do entregador, concepção §5 / LGPD):
   *   1. pedido.status == 'a_caminho' (fora disso o cliente não precisa ver);
   *   2. entregador com consentimentoLocalizacao == true;
   *   3. último ponto de telemetria com menos de POSICAO_MAX_IDADE_MS.
   * Qualquer falha → null (fail-soft, sem vazar estado interno).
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

/** "Alzira Pereira Souza" → "Alzira" (mínimo necessário por LGPD). */
export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? '';
}
