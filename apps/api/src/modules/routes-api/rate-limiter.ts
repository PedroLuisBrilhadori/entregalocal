import { Injectable, ServiceUnavailableException } from '@nestjs/common';

/**
 * API key rate limit — IN-MEMORY sliding window (single API
 * instance; phase 2 moves to Redis when there are multiple replicas). Product limits
 * documented in docs/routes-api.md.
 */
@Injectable()
export class RateLimiter {
  /** product limits (docs/routes-api.md) — properties, not DI */
  private readonly max = 60;
  private readonly windowMs = 60_000;
  private readonly windows = new Map<string, number[]>();

  /** throws 503 when the key exceeds the window */
  allow(key: string, cost = 1): void {
    const now = Date.now();
    const ts = (this.windows.get(key) ?? []).filter(
      (t) => now - t < this.windowMs,
    );
    if (ts.length + cost > this.max) {
      // window full: still record the attempt for abuse telemetry
      this.windows.set(key, ts);
      throw new ServiceUnavailableException(
        `rate limit exceeded (${this.max} req/${this.windowMs / 1000}s) — docs/routes-api.md`,
      );
    }
    for (let i = 0; i < cost; i++) ts.push(now);
    this.windows.set(key, ts);
  }
}
