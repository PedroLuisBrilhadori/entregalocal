import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { matrizEuclidiana, type Ponto } from './sequenciamento';

/**
 * Aquisição da matriz de tempos (concepção §4.2): OSRM `/table` quando no ar;
 * senão cai em euclidiana a ~40 km/h — cidade pequena, serve p/ demo.
 * O sequenciamento em si é função pura (`sequenciamento.ts`).
 */
@Injectable()
export class SequenciamentoService {
  private readonly logger = new Logger(SequenciamentoService.name);

  constructor(private readonly config: ConfigService) {}

  /** OSRM /table/v1/driving; fallback euclidiano se o serviço está fora. */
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
        this.logger.warn(`OSRM indisponível (${String(e)}) — fallback euclidiano`);
      }
    }
    return matrizEuclidiana(pontos);
  }
}
