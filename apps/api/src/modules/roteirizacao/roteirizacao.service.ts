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
   * Monta a rota do dia: matriz de tempos (OSRM quando no ar; senão cai em
   * euclidiana a ~40 km/h — cidade pequena, serve p/ demo) + sequenciamento
   * nearest-neighbor + 2-opt (concepção §4).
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

    // índice 0 = origem (a loja); 1..n = paradas
    const pontos: Ponto[] = [
      input.origem,
      ...validos.map((p) => ({ lat: p.lat!, lon: p.lon! })),
    ];
    const matriz = await this.sequenciamento.matrizDeTempos(pontos);
    // 'otima' = Held-Karp exato (≤15 paradas); 'heuristica' = NN + 2-opt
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
   * Lote multi-entregador: N pedidos → K entregadores. Partição por
   * varredura angular (setores contíguos equilibrando tempo estimado) e,
   * por setor, o mesmo sequenciamento nearest-neighbor + 2-opt do planejar.
   * Uma única chamada OSRM p/ a matriz completa.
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
      throw new BadRequestException('entregadorIds contém duplicados');
    }
    await this.exigirEntregadoresDaEmpresa(
      input.empresaId,
      input.entregadorIds,
    );

    const validos = await this.carregarPedidosValidos(
      input.empresaId,
      input.pedidoIds,
    );

    // índice 0 = origem; 1..n = paradas (mesma ordem de `validos`)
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

  /** Rotas do dia p/ o dashboard (default: hoje), createdAt DESC. */
  async listarRotasDaEmpresa(
    empresaId: string,
    data?: string,
  ): Promise<RotaDto[]> {
    await this.empresas.buscar(empresaId); // garante tenant válido
    const dia = data ?? new Date().toISOString().slice(0, 10);
    const rotas = await this.rotas.find({
      where: { empresaId, data: dia },
      relations: { entregador: true, paradas: { pedido: true } },
      order: { createdAt: 'DESC' },
    });
    return rotas.map(toRotaDto);
  }

  /**
   * Exclui a rota e devolve os pedidos das paradas p/ 'criado', sem
   * entregador — reposição p/ o planejamento (dados de teste acumulados
   * etc.). Update DIRETO no repo (não passa por avancarStatus, que exige a
   * sequência do ciclo de vida): aqui o efeito final é o que importa, e
   * repetir a chamada não muda nada (404 na segunda).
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
      throw new NotFoundException(`rota ${id} não encontrada`);
    }
    // posse: logado só exclui rota da própria empresa (modo demo = sem checagem)
    if (opts?.empresaPermitida && rota.empresaId !== opts.empresaPermitida) {
      throw new ForbiddenException('recurso de outra empresa');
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
      `rota ${rota.id} excluída — ${pedidoIds.length} pedido(s) de volta p/ 'criado'`,
    );
    return { id, excluida: true, pedidosRevertidos: pedidoIds.length };
  }

  /**
   * Pedidos da empresa COM coordenadas — os demais são ignorados com warn
   * (ids de outra empresa, inexistentes ou sem geocode).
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
        'nenhum pedido válido (ids de outra empresa, inexistentes ou sem coordenadas)',
      );
    }
    if (validos.length !== pedidoIds.length) {
      this.logger.warn(
        `${pedidoIds.length - validos.length} pedidos ignorados no planejamento`,
      );
    }
    return validos;
  }

  /** Entregadores têm que existir E pertencer à empresa (regra multi-tenant). */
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
        `entregadores não encontrados nesta empresa: ${faltando.join(', ')}`,
      );
    }
  }

  /**
   * Persiste Rota + RotaParada na sequência dada (índices da matriz completa;
   * 0 = origem) com ETA acumulada, e avança os pedidos da sequência p/
   * 'atribuido' — o mesmo efeito do planejar simples.
   */
  private async materializarRota(input: {
    empresaId: string;
    entregadorId: string;
    matriz: number[][];
    sequencia: number[];
    /** pedidos[i] ↔ índice i+1 da matriz */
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

    // paradas na ordem da sequência, com ETA acumulada desde a origem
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

    // regra do negócio: a jornada termina de volta à matriz — a duração
    // total (o que o comerciante vê) inclui a perna final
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
