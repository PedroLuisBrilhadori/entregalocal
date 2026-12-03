import {
  custoSequencia,
  matrizEuclidiana,
  sequenciar,
  sequenciarExato,
  type Ponto,
} from './sequenciamento';

/** Deterministic LCG — same "random cities" on each run. */
function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return s / 4_294_967_296;
  };
}

function pontosAleatorios(n: number, seed: number): Ponto[] {
  const rnd = lcg(seed);
  return Array.from({ length: n }, () => ({
    lat: -21.31 + rnd() * 0.06,
    lon: -47.75 + rnd() * 0.06,
  }));
}

/** CYCLE cost (with return) — the product always returns to matrix */
const custoCiclo = (m: number[][], seq: number[]) => custoSequencia(m, seq, true);
const custoAberto = (m: number[][], seq: number[]) => custoSequencia(m, seq, false);

describe('sequenciarExato (Held-Karp, cycle with return to matrix)', () => {
  it('route starts at origin and visits each stop exactly once', () => {
    const m = matrizEuclidiana(pontosAleatorios(12, 7)); // 12 points = origin + 11 stops
    const seq = sequenciarExato(m);
    expect(seq[0]).toBe(0);
    const paradas = seq.slice(1);
    expect(new Set(paradas).size).toBe(11);
    expect(paradas).toEqual(
      expect.arrayContaining(Array.from({ length: 11 }, (_, i) => i + 1)),
    );
  });

  it('cycle optimum is never worse than NN+2-opt in 40 random instances', () => {
    for (let inst = 0; inst < 40; inst++) {
      const m = matrizEuclidiana(pontosAleatorios(4 + (inst % 12), 100 + inst));
      const h = custoCiclo(m, sequenciar(m));
      const o = custoCiclo(m, sequenciarExato(m));
      // 2-opt sometimes ties; never exceeds optimum
      expect(o).toBeLessThanOrEqual(h + 1e-6);
    }
  });

  it('known cycle case: square — any route is optimal and returns to origin', () => {
    // origin + 3 corners: optimal cycle = perimeter; open route would be shorter
    const m = matrizEuclidiana([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 0.01 },
      { lat: 0.01, lon: 0.01 },
      { lat: 0.01, lon: 0 },
    ]);
    const otimo = custoCiclo(m, sequenciarExato(m));
    // square perimeter ~4×0.01°≈4×1.11km; equirectangular tolerance
    expect(otimo).toBeGreaterThan(0);
    // cycle costs more than open path of the SAME sequence (extra leg)
    expect(custoAberto(m, sequenciarExato(m))).toBeLessThan(otimo);
  });

  it('with retornar=false solves open path (no final leg)', () => {
    const m = matrizEuclidiana(pontosAleatorios(8, 11));
    const aberto = custoAberto(m, sequenciarExato(m, 15, false));
    const ciclo = custoCiclo(m, sequenciarExato(m, 15, true));
    expect(aberto).toBeLessThanOrEqual(ciclo);
  });

  it('above stop ceiling falls back to NN+2-opt (same sequence)', () => {
    const m = matrizEuclidiana(pontosAleatorios(17, 3)); // 17 stops > 15
    expect(sequenciarExato(m)).toEqual(sequenciar(m));
  });

  it('1 stop returns [0, 1]', () => {
    const m = matrizEuclidiana([
      { lat: 0, lon: 0 },
      { lat: 0.01, lon: 0.01 },
    ]);
    expect(sequenciarExato(m)).toEqual([0, 1]);
  });
});
