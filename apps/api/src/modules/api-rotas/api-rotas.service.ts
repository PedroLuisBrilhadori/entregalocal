import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  custoSequencia,
  sequenciar,
  sequenciarExato,
  type EstrategiaSequenciamento,
} from '../roteirizacao/sequenciamento';
import type { LatLonDto, OtimizarDto } from './dtos/api-rotas.dto';

type Ponto = { lat: number; lon: number };

/**
 * Routing-as-a-Service — the Cravinhos map and router as an API
 * PRODUCT (docs/api-rotas.md). Real road network (self-hosted OSRM) + TSP with
 * two strategies. Without OSRM running, the service degrades with a 503 honest error —
 * paid product does not invent answers.
 */
@Injectable()
export class ApiRotasService {
  private readonly logger = new Logger(ApiRotasService.name);

  constructor(private readonly config: ConfigService) {}

  private osrmUrl(): string | null {
    return this.config.get<string>('OSRM_URL') || null;
  }

  private coords(p: Ponto): string {
    return `${p.lon},${p.lat}`;
  }

  /** GET /route of OSRM with geojson geometry */
  async rota(waypoints: Ponto[]): Promise<{
    distanciaM: number;
    duracaoS: number;
    geometria: { type: 'LineString'; coordinates: number[][] };
  }> {
    const url = this.osrmUrl();
    if (!url) throw new ServiceUnavailableException('router unavailable');
    const r = await fetch(
      `${url}/route/v1/driving/${waypoints.map((p) => this.coords(p)).join(';')}?overview=full&geometries=geojson`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!r.ok) {
      throw new BadGatewayException(`OSRM responded with ${r.status}`);
    }
    const j = (await r.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry: { type: string; coordinates: number[][] };
      }>;
      code?: string;
    };
    if (j.code !== 'Ok' || !j.routes?.[0]) {
      throw new BadGatewayException(
        `route not found between points (${j.code ?? '?'})`,
      );
    }
    return {
      distanciaM: j.routes[0].distance,
      duracaoS: j.routes[0].duration,
      geometria: j.routes[0].geometry as {
        type: 'LineString';
        coordinates: number[][];
      },
    };
  }

  /** /table of OSRM — matrix of durations (s) between all pairs */
  async matriz(pontos: Ponto[]): Promise<number[][]> {
    const url = this.osrmUrl();
    if (!url) throw new ServiceUnavailableException('router unavailable');
    const r = await fetch(
      `${url}/table/v1/driving/${pontos.map((p) => this.coords(p)).join(';')}?annotations=duration`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!r.ok) throw new BadGatewayException(`OSRM responded with ${r.status}`);
    const j = (await r.json()) as {
      durations?: (number | null)[][];
      code?: string;
    };
    if (j.code !== 'Ok' || !j.durations) {
      throw new BadGatewayException(`matrix unavailable (${j.code ?? '?'})`);
    }
    return j.durations.map((row) =>
      row.map((d) => d ?? Number.POSITIVE_INFINITY),
    );
  }

  /**
   * Stop optimization (TSP with real street times): fixed origin,
   * optimal sequence (Held-Karp) or heuristic (NN+2-opt), accumulated ETAs
   * and journey duration. `retornar` (default) closes the cycle at the origin.
   */
  async otimizar(dto: OtimizarDto): Promise<{
    estrategia: EstrategiaSequenciamento;
    retornar: boolean;
    ordem: number[]; // stop indices in the sequence (0-based, as entered)
    etasMin: number[]; // arrival at each stop, in the order above
    duracaoTotalMin: number;
  }> {
    const pontos = [dto.origem, ...dto.paradas];
    const m = await this.matriz(pontos);
    const estrategia: EstrategiaSequenciamento = dto.estrategia ?? 'heuristica';
    const retornar = dto.retornar ?? true;
    const seq =
      estrategia === 'otima'
        ? sequenciarExato(m, 15, retornar)
        : sequenciar(m, retornar);

    const etasMin: number[] = [];
    let t = 0;
    let prev = 0;
    for (let i = 1; i < seq.length; i++) {
      t += m[prev][seq[i]];
      if (seq[i] !== 0) etasMin.push(Math.round(t / 60));
      prev = seq[i];
    }
    return {
      estrategia,
      retornar,
      ordem: seq.filter((i) => i !== 0).map((i) => i - 1),
      etasMin,
      duracaoTotalMin: Math.round(custoSequencia(m, seq, retornar) / 60),
    };
  }
}
