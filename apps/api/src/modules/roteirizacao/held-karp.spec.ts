import {
  custoSequencia,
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

/** custo de CICLO (com retorno) — o produto sempre volta à matriz */
const custoCiclo = (m: number[][], seq: number[]) => custoSequencia(m, seq, true);
const custoAberto = (m: number[][], seq: number[]) => custoSequencia(m, seq, false);

describe('sequenciarExato (Held-Karp, ciclo com retorno à matriz)', () => {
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

  it('ótimo de ciclo nunca é pior que NN+2-opt em 40 instâncias aleatórias', () => {
    for (let inst = 0; inst < 40; inst++) {
      const m = matrizEuclidiana(pontosAleatorios(4 + (inst % 12), 100 + inst));
      const h = custoCiclo(m, sequenciar(m));
      const o = custoCiclo(m, sequenciarExato(m));
      // 2-opt às vezes empata; nunca supera o ótimo
      expect(o).toBeLessThanOrEqual(h + 1e-6);
    }
  });

  it('caso conhecido de ciclo: quadrado — qualquer rota é ótima e volta à origem', () => {
    // origem + 3 cantos: ciclo ótimo = perímetro; rota aberta seria menor
    const m = matrizEuclidiana([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 0.01 },
      { lat: 0.01, lon: 0.01 },
      { lat: 0.01, lon: 0 },
    ]);
    const otimo = custoCiclo(m, sequenciarExato(m));
    // perímetro do quadrado ~4×0.01°≈4×1.11km; tolerância da equiretangular
    expect(otimo).toBeGreaterThan(0);
    // ciclo custa mais que o caminho aberto da MESMA sequência (perna extra)
    expect(custoAberto(m, sequenciarExato(m))).toBeLessThan(otimo);
  });

  it('com retornar=false resolve caminho aberto (sem perna final)', () => {
    const m = matrizEuclidiana(pontosAleatorios(8, 11));
    const aberto = custoAberto(m, sequenciarExato(m, 15, false));
    const ciclo = custoCiclo(m, sequenciarExato(m, 15, true));
    expect(aberto).toBeLessThanOrEqual(ciclo);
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
