import { Injectable, ServiceUnavailableException } from '@nestjs/common';

/**
 * Rate limit por chave de API — janela deslizante EM MEMÓRIA (uma instância
 * da API; fase 2 move p/ Redis quando houver múltiplas réplicas). Limites do
 * produto documentados em docs/api-rotas.md.
 */
@Injectable()
export class RateLimiter {
  /** limites do produto (docs/api-rotas.md) — propriedades, não DI */
  private readonly max = 60;
  private readonly janelaMs = 60_000;
  private readonly janelas = new Map<string, number[]>();

  /** throws 429 quando a chave estoura a janela */
  permitir(chave: string, custo = 1): void {
    const agora = Date.now();
    const ts = (this.janelas.get(chave) ?? []).filter(
      (t) => agora - t < this.janelaMs,
    );
    if (ts.length + custo > this.max) {
      // janela cheia: registra mesmo assim o tentativa p/ telemetria de abuso
      this.janelas.set(chave, ts);
      throw new ServiceUnavailableException(
        `rate limit excedido (${this.max} req/${this.janelaMs / 1000}s) — docs/api-rotas.md`,
      );
    }
    for (let i = 0; i < custo; i++) ts.push(agora);
    this.janelas.set(chave, ts);
  }
}
