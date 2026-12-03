import {
  BadRequestException,
  Injectable,
  Logger,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { Rota } from '../../database/entities/rota.entity';
import { RotaParada } from '../../database/entities/rota-parada.entity';
import { EmpresasService } from '../empresas/empresas.service';
import { PedidosService } from '../pedidos/pedidos.service';
import { toRotaDto, type RotaDto } from './dtos/listar-rotas.dto';
import {
  particaoSweep,
  sequenciar,
  sequenciarExato,
  sequenciarSetor,
  type EstrategiaSequenciamento,
  type Ponto,
} from './sequenciamento';
import { SequenciamentoService } from './sequenciamento.service';

@Injectable()
export class RoteirizacaoService {
  private readonly logger = new Logger(RoteirizacaoService.name);

  constructor(
    @InjectRepository(Pedido)
    private readonly pedidosRepo: Repository<Pedido>,
    @InjectRepository(Rota)
    private readonly rotas: Repository<Rota>,
    @InjectRepository(RotaParada)
    private readonly paradas: Repository<RotaParada>,
    @InjectRepository(Entregador)
    private readonly entregadoresRepo: Repository<Entregador>,
    private readonly pedidos: PedidosService,
    private readonly empresas: EmpresasService,
    private readonly sequenciamento: SequenciamentoService,
  ) {}

  /**
   * Builds today's route: time matrix (OSRM when up; otherwise falls back to
   * euclidean at ~40 km/h — small town, works for demo) + sequencing
   * nearest-neighbor + 2-opt (design §4).
   */
  async planejar(input: {
    empresaId: string;
    entregadorId: string;
    pedidoIds: string[];
    origem: Ponto;
    estrategia?: EstrategiaSequenciamento;
  }): Promise<{
    rotaId: string;
    ordem: string[];
    duracaoMin: number;
    estrategia: EstrategiaSequenciamento;
  }> {
    const validos = await this.carregarPedidosValidos(
      input.empresaId,
      input.pedidoIds,
    );

    // index 0 = origin (the store); 1..n = stops
    const pontos: Ponto[] = [
      input.origem,
      ...validos.map((p) => ({ lat: p.lat!, lon: p.lon! })),
    ];
    const matriz = await this.sequenciamento.matrizDeTempos(pontos);
    // 'otima' = exact Held-Karp (≤15 stops); 'heuristica' = NN + 2-opt
    const sequencia =
      input.estrategia === 'otima' ? sequenciarExato(matriz) : sequenciar(matriz);

    const feito = await this.materializarRota({
      empresaId: input.empresaId,
      entregadorId: input.entregadorId,
      matriz,
      sequencia,
      pedidos: validos,
    });
    return { ...feito, estrategia: input.estrategia ?? 'heuristica' };
  }

  /**
   * Multi-driver batch: N orders → K drivers. Partitioning by
   * angular sweep (contiguous sectors balancing estimated time) and,
   * per sector, the same nearest-neighbor + 2-opt sequencing as planejar.
   * A single OSRM call for the complete matrix.
   */
  async planejarLote(input: {
    empresaId: string;
    entregadorIds: string[];
    pedidoIds: string[];
    origem: Ponto;
    estrategia?: EstrategiaSequenciamento;
  }): Promise<{
    rotas: {
      entregadorId: string;
      rotaId: string;
      ordem: string[];
      duracaoMin: number;
    }[];
    ignorados: number;
    estrategia: EstrategiaSequenciamento;
  }> {
    if (new Set(input.entregadorIds).size !== input.entregadorIds.length) {
      throw new BadRequestException('entregadorIds contains duplicates');
    }
    await this.exigirEntregadoresDaEmpresa(
      input.empresaId,
      input.entregadorIds,
    );

    const validos = await this.carregarPedidosValidos(
      input.empresaId,
      input.pedidoIds,
    );

    // index 0 = origin; 1..n = stops (same order as `validos`)
    const paradas = validos.map((p) => ({ lat: p.lat!, lon: p.lon! }));
    const matriz = await this.sequenciamento.matrizDeTempos([
      input.origem,
      ...paradas,
    ]);
    const setores = particaoSweep(
      input.origem,
      paradas,
      matriz,
      input.entregadorIds.length,
    );

    const estrategia = input.estrategia ?? 'heuristica';
    const rotas = [];
    for (let s = 0; s < setores.length; s++) {
      const { sequencia } = sequenciarSetor(matriz, setores[s], estrategia);
      const feito = await this.materializarRota({
        empresaId: input.empresaId,
        entregadorId: input.entregadorIds[s],
        matriz,
        sequencia,
        pedidos: validos,
      });
      rotas.push({ entregadorId: input.entregadorIds[s], ...feito });
    }

    return {
      rotas,
      ignorados: input.pedidoIds.length - validos.length,
      estrategia,
    };
  }

  /** Routes of the day for dashboard (default: today), createdAt DESC. */
  async listarRotasDaEmpresa(
    empresaId: string,
    data?: string,
  ): Promise<RotaDto[]> {
    await this.empresas.buscar(empresaId); // ensures valid tenant
    const dia = data ?? new Date().toISOString().slice(0, 10);
    const rotas = await this.rotas.find({
      where: { empresaId, data: dia },
      relations: { entregador: true, paradas: { pedido: true } },
      order: { createdAt: 'DESC' },
    });
    return rotas.map(toRotaDto);
  }

  /**
   * Deletes route and returns stop orders to 'created', without
   * driver — replacement for planning (accumulated test data
   * etc.). DIRECT update in repo (does not pass through avancarStatus, which requires
   * lifecycle sequence): here the final effect is what matters, and
   * repeating the call changes nothing (404 on the second).
   */
  async excluir(
    id: string,
    opts?: { empresaPermitida?: string },
  ): Promise<{
    id: string;
    excluida: boolean;
    pedidosRevertidos: number;
  }> {
    const rota = await this.rotas.findOne({
      where: { id },
      relations: { paradas: true },
    });
    if (!rota) {
      throw new NotFoundException(`route ${id} not found`);
    }
    // ownership: logged-in only deletes route of own company (demo mode = no check)
    if (opts?.empresaPermitida && rota.empresaId !== opts.empresaPermitida) {
      throw new ForbiddenException('resource from another company');
    }

    const pedidoIds = (rota.paradas ?? []).map((p) => p.pedidoId);
    if (pedidoIds.length > 0) {
      await this.pedidosRepo.update(
        { id: In(pedidoIds) },
        { status: 'criado', entregadorId: null, rotaId: null },
      );
    }
    await this.paradas.delete({ rotaId: rota.id });
    await this.rotas.delete(rota.id);

    this.logger.log(
      `route ${rota.id} deleted — ${pedidoIds.length} order(s) back to 'created'`,
    );
    return { id, excluida: true, pedidosRevertidos: pedidoIds.length };
  }

  /**
   * Company orders WITH coordinates — others are ignored with warn
   * (other company IDs, non-existent, or without geocode).
   */
  private async carregarPedidosValidos(
    empresaId: string,
    pedidoIds: string[],
  ): Promise<Pedido[]> {
    const lista = await this.pedidosRepo.find({
      where: { id: In(pedidoIds), empresaId },
    });
    const validos = lista.filter((p) => p.lat != null && p.lon != null);
    if (validos.length < 1) {
      throw new BadRequestException(
        'no valid orders (other company IDs, non-existent, or without coordinates)',
      );
    }
    if (validos.length !== pedidoIds.length) {
      this.logger.warn(
        `${pedidoIds.length - validos.length} orders ignored in planning`,
      );
    }
    return validos;
  }

  /** Drivers must exist AND belong to the company (multi-tenant rule). */
  private async exigirEntregadoresDaEmpresa(
    empresaId: string,
    ids: string[],
  ): Promise<void> {
    const encontrados = await this.entregadoresRepo.find({
      where: { id: In(ids), empresaId },
    });
    if (encontrados.length !== ids.length) {
      const achados = new Set(encontrados.map((e) => e.id));
      const faltando = ids.filter((id) => !achados.has(id));
      throw new BadRequestException(
        `delivery drivers not found in this company: ${faltando.join(', ')}`,
      );
    }
  }

  /**
   * Persists Route + RouteStop in the given sequence (complete matrix indices;
   * 0 = origin) with accumulated ETA, and advances sequence orders to
   * 'atribuido' — same effect as simple planning.
   */
  private async materializarRota(input: {
    empresaId: string;
    entregadorId: string;
    matriz: number[][];
    sequencia: number[];
    /** orders[i] ↔ matrix index i+1 */
    pedidos: Pedido[];
  }): Promise<{ rotaId: string; ordem: string[]; duracaoMin: number }> {
    const hoje = new Date().toISOString().slice(0, 10);
    const rota = await this.rotas.save(
      this.rotas.create({
        empresaId: input.empresaId,
        entregadorId: input.entregadorId,
        data: hoje,
        status: 'planejada',
      }),
    );

    // stops in sequence order, with accumulated ETA from origin
    let t = 0;
    let prev = 0;
    const paradas: RotaParada[] = [];
    for (let i = 1; i < input.sequencia.length; i++) {
      const idx = input.sequencia[i];
      t += input.matriz[prev][idx];
      paradas.push(
        this.paradas.create({
          rotaId: rota.id,
          pedidoId: input.pedidos[idx - 1].id,
          ordem: i,
          etaMin: Math.round(t / 60),
        }),
      );
      prev = idx;
    }
    await this.paradas.save(paradas);

    // business rule: the journey ends back at the matrix — total duration
    // (what the merchant sees) includes the final leg
    const retornoSeg =
      paradas.length > 0 ? input.matriz[input.sequencia[input.sequencia.length - 1]][0] : 0;
    rota.retornoMin = Math.round(retornoSeg / 60);
    await this.rotas.save(rota);

    const daRota = paradas.map((p) => input.pedidos.find((x) => x.id === p.pedidoId)!);
    for (const p of daRota) {
      await this.pedidos.avancarStatus(p.id, 'atribuido', {
        entregadorId: input.entregadorId,
      });
    }

    return {
      rotaId: rota.id,
      ordem: paradas.map((x) => x.pedidoId),
      duracaoMin: Math.round((t + retornoSeg) / 60),
    };
  }
}
