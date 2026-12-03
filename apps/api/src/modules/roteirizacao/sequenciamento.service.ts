import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { matrizEuclidiana, type Ponto } from './sequenciamento';

/**
 * Acquisition of time matrix (design §4.2): OSRM `/table` when up;
 * otherwise falls back to euclidean at ~40 km/h — small town, works for demo.
 * Sequencing itself is a pure function (`sequenciamento.ts`).
 */
@Injectable()
export class SequenciamentoService {
  private readonly logger = new Logger(SequenciamentoService.name);

  constructor(private readonly config: ConfigService) {}

  /** OSRM /table/v1/driving; euclidean fallback if service is down. */
  async matrizDeTempos(pontos: Ponto[]): Promise<number[][]> {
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
        this.logger.warn(`OSRM unavailable (${String(e)}) — euclidean fallback`);
      }
    }
    return matrizEuclidiana(pontos);
  }
}
