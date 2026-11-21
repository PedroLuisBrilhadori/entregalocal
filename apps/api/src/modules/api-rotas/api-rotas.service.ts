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
 * Routing-as-a-Service — o mapa e o roteador de Cravinhos como PRODUTO de
 * API (docs/api-rotas.md). Malha viária real (OSRM self-hosted) + TSP com
 * duas estratégias. Sem OSRM no ar o serviço degrada com 503 honesto —
 * produto pago não inventa resposta.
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

  /** GET /route do OSRM com geometria geojson */
  async rota(waypoints: Ponto[]): Promise<{
    distanciaM: number;
    duracaoS: number;
    geometria: { type: 'LineString'; coordinates: number[][] };
  }> {
    const url = this.osrmUrl();
    if (!url) throw new ServiceUnavailableException('roteador indisponível');
    const r = await fetch(
      `${url}/route/v1/driving/${waypoints.map((p) => this.coords(p)).join(';')}?overview=full&geometries=geojson`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!r.ok) {
      throw new BadGatewayException(`OSRM respondeu ${r.status}`);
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
        `rota não encontrada entre os pontos (${j.code ?? '?'})`,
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

  /** /table do OSRM — matriz de durações (s) entre todos os pares */
  async matriz(pontos: Ponto[]): Promise<number[][]> {
    const url = this.osrmUrl();
    if (!url) throw new ServiceUnavailableException('roteador indisponível');
    const r = await fetch(
      `${url}/table/v1/driving/${pontos.map((p) => this.coords(p)).join(';')}?annotations=duration`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!r.ok) throw new BadGatewayException(`OSRM respondeu ${r.status}`);
    const j = (await r.json()) as {
      durations?: (number | null)[][];
      code?: string;
    };
    if (j.code !== 'Ok' || !j.durations) {
      throw new BadGatewayException(`matriz indisponível (${j.code ?? '?'})`);
    }
    return j.durations.map((row) =>
      row.map((d) => d ?? Number.POSITIVE_INFINITY),
    );
  }

  /**
   * Otimização de paradas (TSP com tempos de rua reais): origem fixa,
   * sequência ótima (Held-Karp) ou heurística (NN+2-opt), ETAs acumuladas
   * e duração da jornada. `retornar` (default) fecha o ciclo na origem.
   */
  async otimizar(dto: OtimizarDto): Promise<{
    estrategia: EstrategiaSequenciamento;
    retornar: boolean;
    ordem: number[]; // índices das paradas na sequência (0-based, como entrou)
    etasMin: number[]; // chegada em cada parada, na ordem acima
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
