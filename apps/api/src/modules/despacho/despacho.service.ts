import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Empresa } from '../../database/entities/empresa.entity';
import { Entregador } from '../../database/entities/entregador.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { RotaParada } from '../../database/entities/rota-parada.entity';
import { Rota } from '../../database/entities/rota.entity';
import { TelemetriaPonto } from '../../database/entities/telemetria-ponto.entity';
import { SequenciamentoService } from '../roteirizacao/sequenciamento.service';
import {
  avaliarCandidato,
  recomendar,
  type ResultadoCandidato,
} from './cenarios';

/** telemetry older than this = delivery person "without position" (stays at store) */
const POSICAO_MAX_IDADE_MS = 15 * 60 * 1000;

@Injectable()
export class DespachoService {
  private readonly logger = new Logger(DespachoService.name);

  constructor(
    @InjectRepository(Empresa)
    private readonly empresas: Repository<Empresa>,
    @InjectRepository(Entregador)
    private readonly entregadores: Repository<Entregador>,
    @InjectRepository(Pedido)
    private readonly pedidos: Repository<Pedido>,
    @InjectRepository(Rota)
    private readonly rotas: Repository<Rota>,
    @InjectRepository(RotaParada)
    private readonly paradas: Repository<RotaParada>,
    @InjectRepository(TelemetriaPonto)
    private readonly telemetria: Repository<TelemetriaPonto>,
    private readonly sequenciamento: SequenciamentoService,
  ) {}

  /**
   * Decides what to do with a ready order: divert someone on route to
   * the store (scenario B), wait for natural return (A) or send an
   * available one. Evaluates ALL active delivery personnel of the company.
   */
  async avaliarRecarga(empresaId: string, novoPedidoId: string) {
    const empresa = await this.empresas.findOneBy({ id: empresaId });
    if (!empresa) throw new NotFoundException(`company ${empresaId} not found`);

    const novo = await this.pedidos.findOneBy({
      id: novoPedidoId,
      empresaId,
    });
    if (!novo) throw new NotFoundException(`order ${novoPedidoId} not found`);
    if (novo.lat == null || novo.lon == null) {
      throw new BadRequestException(
        'new order without coordinates — geocode before dispatching',
      );
    }

    const candidatos = await this.entregadores.find({
      where: { empresaId, status: In(['em_rota', 'disponivel']) },
    });
    if (candidatos.length === 0) {
      throw new BadRequestException('no active delivery personnel to dispatch');
    }

    const hoje = new Date().toISOString().slice(0, 10);
    const prontaEmSeg =
      novo.prontoEm != null
        ? (novo.prontoEm.getTime() - Date.now()) / 1000
        : 0;

    const resultados: ResultadoCandidato[] = [];
    for (const e of candidatos) {
      const restantes = await this.destinosRestantes(e.id, hoje);
      const posicao = await this.posicaoAtual(e, empresa);
      // points: [store, position, ...remaining, new]
      const pontos = [
        { lat: empresa.lat!, lon: empresa.lon! },
        posicao,
        ...restantes.map((p) => ({ lat: p.lat!, lon: p.lon! })),
        { lat: novo.lat, lon: novo.lon },
      ];
      let matriz: number[][];
      try {
        matriz = await this.sequenciamento.matrizDeTempos(pontos);
      } catch (err) {
        this.logger.warn(`matrix failed for ${e.nome}: ${String(err)}`);
        continue;
      }
      resultados.push(
        avaliarCandidato({
          entregadorId: e.id,
          nome: e.nome,
          matriz,
          restantes: restantes.map((_, i) => 2 + i),
          novoIdx: pontos.length - 1,
          prontaEmSeg,
        }),
      );
    }

    const melhor = recomendar(resultados);
    return {
      empresaId,
      novoPedidoId,
      novoPedidoCliente: novo.clienteNome,
      recomendado: melhor,
      candidatos: resultados.sort((a, b) => a.score - b.score),
    };
  }

  /** today's stops not yet delivered (orders with coords) */
  private async destinosRestantes(entregadorId: string, hoje: string) {
    const rota = await this.rotas.findOne({
      where: { entregadorId, data: hoje },
      relations: { paradas: { pedido: true } },
      order: { createdAt: 'DESC' },
    });
    if (!rota) return [];
    return (rota.paradas ?? [])
      .filter((p) => ['pendente', 'em_rota'].includes(p.status))
      .filter((p) => p.pedido?.lat != null && p.pedido?.lon != null)
      .map((p) => p.pedido!);
    }

  /** last telemetry point; without recent reading, assumes store */
  private async posicaoAtual(e: Entregador, empresa: Empresa) {
    const ultimo = await this.telemetria.findOne({
      where: { entregadorId: e.id },
      order: { capturadoEm: 'DESC' },
    });
    if (
      ultimo &&
      Date.now() - ultimo.capturadoEm.getTime() < POSICAO_MAX_IDADE_MS
    ) {
      return { lat: ultimo.lat, lon: ultimo.lon };
    }
    return { lat: empresa.lat!, lon: empresa.lon! };
  }
}
