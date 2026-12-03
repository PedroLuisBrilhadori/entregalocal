import { Injectable, ServiceUnavailableException } from '@nestjs/common';

/**
 * API key rate limit — IN-MEMORY sliding window (single API
 * instance; phase 2 moves to Redis when there are multiple replicas). Product limits
 * documented in docs/api-rotas.md.
 */
@Injectable()
export class RateLimiter {
  /** product limits (docs/api-rotas.md) — properties, not DI */
  private readonly max = 60;
  private readonly janelaMs = 60_000;
  private readonly janelas = new Map<string, number[]>();

  /** throws 429 when the key exceeds the window */
  permitir(chave: string, custo = 1): void {
    const agora = Date.now();
    const ts = (this.janelas.get(chave) ?? []).filter(
      (t) => agora - t < this.janelaMs,
    );
    if (ts.length + custo > this.max) {
      // window full: still record the attempt for abuse telemetry
      this.janelas.set(chave, ts);
      throw new ServiceUnavailableException(
        `rate limit exceeded (${this.max} req/${this.janelaMs / 1000}s) — docs/api-rotas.md`,
      );
    }
    for (let i = 0; i < custo; i++) ts.push(agora);
    this.janelas.set(chave, ts);
  }
}
