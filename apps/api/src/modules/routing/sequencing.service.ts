import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { euclideanMatrix, type Point } from './sequencing';

/**
 * Acquisition of time matrix (design §4.2): OSRM `/table` when up;
 * otherwise falls back to euclidean at ~40 km/h — small town, works for demo.
 * Sequencing itself is a pure function (`sequencing.ts`).
 */
@Injectable()
export class SequencingService {
  private readonly logger = new Logger(SequencingService.name);

  constructor(private readonly config: ConfigService) {}

  /** OSRM /table/v1/driving; euclidean fallback if service is down. */
  async timeMatrix(points: Point[]): Promise<number[][]> {
    const osrmUrl = this.config.get<string>('OSRM_URL');
    if (osrmUrl) {
      try {
        const coords = points.map((p) => `${p.lon},${p.lat}`).join(';');
        const r = await fetch(
          `${osrmUrl}/table/v1/driving/${coords}?annotations=duration`,
          { signal: AbortSignal.timeout(4000) },
        );
        if (r.ok) {
          const j = (await r.json()) as { durations?: (number | null)[][] };
          if (
            j.durations &&
            j.durations.length === points.length &&
            j.durations.every((row) => row.length === points.length)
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
    return euclideanMatrix(points);
  }
}
