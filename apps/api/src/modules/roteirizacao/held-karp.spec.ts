import {
  matrizEuclidiana,
  sequenciar,
  sequenciarExato,
  type Ponto,
} from './sequenciamento';

/** LCG determinístico — mesmas "cidades aleatórias" a cada run. */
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

function custo(matriz: number[][], seq: number[]): number {
  let t = 0;
  for (let i = 1; i < seq.length; i++) t += matriz[seq[i - 1]][seq[i]];
  return t;
}

describe('sequenciarExato (Held-Karp)', () => {
  it('rota começa na origem e visita cada parada exatamente uma vez', () => {
    const m = matrizEuclidiana(pontosAleatorios(12, 7)); // 12 pontos = origem + 11 paradas
    const seq = sequenciarExato(m);
    expect(seq[0]).toBe(0);
    const paradas = seq.slice(1);
    expect(new Set(paradas).size).toBe(11);
    expect(paradas).toEqual(
      expect.arrayContaining(Array.from({ length: 11 }, (_, i) => i + 1)),
    );
  });

  it('ótimo nunca é pior que NN+2-opt em 40 instâncias aleatórias', () => {
    for (let inst = 0; inst < 40; inst++) {
      const m = matrizEuclidiana(pontosAleatorios(4 + (inst % 12), 100 + inst));
      const h = custo(m, sequenciar(m));
      const o = custo(m, sequenciarExato(m));
      // 2-opt às vezes empata; nunca supera o ótimo
      expect(o).toBeLessThanOrEqual(h + 1e-6);
    }
  });

  it('caso onde NN é obviamente subótimo e o exato acha o melhor caminho', () => {
    // linha: origem 0, paradas 1..4 dispostas para NN cair em zigue e o
    // ótimo ser a varredura em uma direção
    const m = matrizEuclidiana([
      { lat: 0, lon: 0 },
      { lat: 0.01, lon: 0.006 },
      { lat: 0.01, lon: 0.002 },
      { lat: 0.01, lon: 0.008 },
      { lat: 0.01, lon: 0.004 },
    ]);
    const otima = custo(m, sequenciarExato(m));
    // o ótimo em linha é varrer em ordem monotônica de lon
    const monotonica = [0, 2, 4, 1, 3]; // 0.002 → 0.004 → 0.006 → 0.008
    expect(otima).toBeCloseTo(custo(m, monotonica), 6);
  });

  it('acima do teto de paradas cai no NN+2-opt (mesma sequência)', () => {
    const m = matrizEuclidiana(pontosAleatorios(17, 3)); // 17 paradas > 15
    expect(sequenciarExato(m)).toEqual(sequenciar(m));
  });

  it('1 parada devolve [0, 1]', () => {
    const m = matrizEuclidiana([
      { lat: 0, lon: 0 },
      { lat: 0.01, lon: 0.01 },
    ]);
    expect(sequenciarExato(m)).toEqual([0, 1]);
  });
});
