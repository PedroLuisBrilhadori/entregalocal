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

/** telemetria mais velha que isso = motoboy "sem posição" (fica na matriz) */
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
   * Decide o que fazer com um pedido pronto: desviar alguém em rota à
   * matriz (cenário B), esperar o retorno natural (A) ou enviar um
   * disponível. Avalia TODOS os entregadores ativos da empresa.
   */
  async avaliarRecarga(empresaId: string, novoPedidoId: string) {
    const empresa = await this.empresas.findOneBy({ id: empresaId });
    if (!empresa) throw new NotFoundException(`empresa ${empresaId} não encontrada`);

    const novo = await this.pedidos.findOneBy({
      id: novoPedidoId,
      empresaId,
    });
    if (!novo) throw new NotFoundException(`pedido ${novoPedidoId} não encontrado`);
    if (novo.lat == null || novo.lon == null) {
      throw new BadRequestException(
        'novo pedido sem coordenadas — georreferencie antes de despachar',
      );
    }

    const candidatos = await this.entregadores.find({
      where: { empresaId, status: In(['em_rota', 'disponivel']) },
    });
    if (candidatos.length === 0) {
      throw new BadRequestException('nenhum entregador ativo para despachar');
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
      // pontos: [matriz, posição, ...restantes, novo]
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
        this.logger.warn(`matriz falhou p/ ${e.nome}: ${String(err)}`);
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

  /** paradas de hoje ainda não entregues (pedidos com coords) */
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

  /** último ponto de telemetria; sem leitura recente, assume a matriz */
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
