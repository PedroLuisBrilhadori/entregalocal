import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Pedido } from '../../database/entities/pedido.entity';
import { Rota } from '../../database/entities/rota.entity';
import { RotaParada } from '../../database/entities/rota-parada.entity';
import { PedidosService } from '../pedidos/pedidos.service';

type Ponto = { lat: number; lon: number };

@Injectable()
export class RoteirizacaoService {
  private readonly logger = new Logger(RoteirizacaoService.name);

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(Pedido)
    private readonly pedidosRepo: Repository<Pedido>,
    @InjectRepository(Rota)
    private readonly rotas: Repository<Rota>,
    @InjectRepository(RotaParada)
    private readonly paradas: Repository<RotaParada>,
    private readonly pedidos: PedidosService,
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
  }): Promise<{ rotaId: string; ordem: string[]; duracaoMin: number }> {
    const lista = await this.pedidosRepo.find({
      where: { id: In(input.pedidoIds), empresaId: input.empresaId },
    });
    const validos = lista.filter((p) => p.lat != null && p.lon != null);
    if (validos.length < 1) {
      throw new BadRequestException(
        'nenhum pedido válido (ids de outra empresa, inexistentes ou sem coordenadas)',
      );
    }
    if (validos.length !== input.pedidoIds.length) {
      this.logger.warn(
        `${input.pedidoIds.length - validos.length} pedidos ignorados no planejamento`,
      );
    }

    // índice 0 = origem (a loja); 1..n = paradas
    const pontos: Ponto[] = [
      input.origem,
      ...validos.map((p) => ({ lat: p.lat!, lon: p.lon! })),
    ];
    const matriz = await this.matrizDeTempos(pontos);
    const sequencia = this.sequenciar(matriz); // ex.: [0, 3, 1, 2]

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
    for (let i = 1; i < sequencia.length; i++) {
      const idx = sequencia[i];
      t += matriz[prev][idx];
      paradas.push(
        this.paradas.create({
          rotaId: rota.id,
          pedidoId: validos[idx - 1].id,
          ordem: i,
          etaMin: Math.round(t / 60),
        }),
      );
      prev = idx;
    }
    await this.paradas.save(paradas);

    for (const p of validos) {
      await this.pedidos.avancarStatus(p.id, 'atribuido', {
        entregadorId: input.entregadorId,
      });
    }

    return {
      rotaId: rota.id,
      ordem: paradas.map((x) => x.pedidoId),
      duracaoMin: Math.round(t / 60),
    };
  }

  /** OSRM /table/v1/driving; fallback euclidiano se o serviço está fora. */
  private async matrizDeTempos(pontos: Ponto[]): Promise<number[][]> {
    const osrmUrl = this.config.get<string>('OSRM_URL');
    if (osrmUrl) {
      try {
        const coords = pontos.map((p) => `${p.lon},${p.lat}`).join(';');
        const r = await fetch(
          `${osrmUrl}/table/v1/driving/${coords}?annotations=duration`,
          { signal: AbortSignal.timeout(4000) },
        );
        if (r.ok) {
          const j = (await r.json()) as { durations?: (number | null)[][] };
          if (
            j.durations &&
            j.durations.length === pontos.length &&
            j.durations.every((row) => row.length === pontos.length)
          ) {
            return j.durations.map((row) =>
              row.map((d) => d ?? Number.POSITIVE_INFINITY),
            );
          }
        }
      } catch (e) {
        this.logger.warn(`OSRM indisponível (${String(e)}) — fallback euclidiano`);
      }
    }
    // ~40 km/h de média urbana numa cidade de 183 km de ruas residenciais
    return pontos.map((a) =>
      pontos.map((b) => (RoteirizacaoService.distKm(a, b) / 40) * 3600),
    );
  }

  /** nearest-neighbor + 2-opt — suficiente para 5–15 paradas. */
  private sequenciar(matriz: number[][]): number[] {
    const n = matriz.length;
    const naoVisitados = new Set<number>(
      Array.from({ length: n }, (_, i) => i).slice(1),
    );
    const rota = [0];
    while (naoVisitados.size > 0) {
      let melhor = -1;
      let melhorD = Number.POSITIVE_INFINITY;
      for (const j of naoVisitados) {
        if (matriz[rota[rota.length - 1]][j] < melhorD) {
          melhorD = matriz[rota[rota.length - 1]][j];
          melhor = j;
        }
      }
      rota.push(melhor);
      naoVisitados.delete(melhor);
    }
    let melhorou = true;
    while (melhorou) {
      melhorou = false;
      for (let i = 1; i < rota.length - 1; i++) {
        for (let k = i + 1; k < rota.length; k++) {
          const ultimo = rota[k + 1] ?? rota[k]; // rota aberta: ponta direita
          const antes = matriz[rota[i - 1]][rota[i]] + matriz[rota[k]][ultimo];
          const depois = matriz[rota[i - 1]][rota[k]] + matriz[rota[i]][ultimo];
          if (depois < antes - 1e-9) {
            const trecho = rota.slice(i, k + 1).reverse();
            rota.splice(i, trecho.length, ...trecho);
            melhorou = true;
          }
        }
      }
    }
    return rota;
  }

  private static distKm(a: Ponto, b: Ponto): number {
    const R = 6371;
    const rad = Math.PI / 180;
    const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
    const y = (b.lat - a.lat) * rad;
    return R * Math.hypot(x, y);
  }
}
