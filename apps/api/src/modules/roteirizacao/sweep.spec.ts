import {
  distKm,
  matrizEuclidiana,
  particaoSweep,
  sequenciar,
  sequenciarSetor,
  type Ponto,
} from './sequenciamento';

/**
 * Sweep partition tests (multi-driver batch) with synthetic matrix —
 * pure functions, no Nest bootstrap.
 *
 * Geometry: origin at center; 6 stops on axes/diagonals. Angular sweep
 * (atan2(dLat, dLon)) visits in order south(6) → east(1) → northeast(2)
 * → north(3) → northwest(4) → west(5).
 */
const ORIGEM: Ponto = { lat: 0, lon: 0 };
const PARADAS: Ponto[] = [
  { lat: 0, lon: 1 }, // index 1 — east, angle 0
  { lat: 1, lon: 1 }, // index 2 — northeast, π/4
  { lat: 1, lon: 0 }, // index 3 — north, π/2
  { lat: 1, lon: -1 }, // index 4 — northwest, 3π/4
  { lat: 0, lon: -1 }, // index 5 — west, π
  { lat: -1, lon: 0 }, // index 6 — south, -π/2
];

/** expected angular sweep order (matrix indices) */
const ANGULAR = [6, 1, 2, 3, 4, 5];

/**
 * Synthetic matrix: manhattan×60s + deterministic perturbation (i·7 + j·13
 * mod 11) to break ties — without ties NN+2-opt is deterministic and the
 * single sector must match direct sequencing.
 */
function matrizSintetica(): number[][] {
  const pontos = [ORIGEM, ...PARADAS];
  const man = (a: Ponto, b: Ponto) =>
    Math.abs(a.lat - b.lat) + Math.abs(a.lon - b.lon);
  return pontos.map((a, i) =>
    pontos.map((b, j) =>
      i === j ? 0 : man(a, b) * 60 + ((i * 7 + j * 13) % 11),
    ),
  );
}

describe('particaoSweep', () => {
  it('K=2: every order appears exactly once, in contiguous sectors', () => {
    const setores = particaoSweep(ORIGEM, PARADAS, matrizSintetica(), 2);

    expect(setores).toHaveLength(2);
    expect(setores.every((s) => s.length >= 1)).toBe(true);

    // contiguous + total coverage: the sectors, in order, reconstruct the
    // sliced angular sweep without leftovers or repetitions
    expect(setores.flat()).toEqual(ANGULAR);

    // every order (index 1..6) exactly 1 time
    const contagem = new Set(setores.flat());
    expect(contagem.size).toBe(6);
    for (let i = 1; i <= 6; i++) expect(contagem.has(i)).toBe(true);
  });

  it('K=3 in 6 points: 3 contiguous sectors covering everything', () => {
    const setores = particaoSweep(ORIGEM, PARADAS, matrizSintetica(), 3);
    expect(setores).toHaveLength(3);
    expect(setores.flat()).toEqual(ANGULAR);
  });

  it('K=1: single sector sequences equal to simple sequenciar', () => {
    const matriz = matrizSintetica();
    const setores = particaoSweep(ORIGEM, PARADAS, matriz, 1);

    expect(setores).toHaveLength(1);
    expect(setores[0]).toEqual(ANGULAR);

    const { sequencia } = sequenciarSetor(matriz, setores[0]);
    expect(sequencia).toEqual(sequenciar(matriz));
  });

  it('K >= number of orders: each sector gets at most 1 stop', () => {
    const matriz = matrizSintetica();

    const comK8 = particaoSweep(ORIGEM, PARADAS, matriz, 8);
    expect(comK8).toHaveLength(6); // only 6 orders exist
    expect(comK8.every((s) => s.length === 1)).toBe(true);
    expect(comK8.flat()).toEqual(ANGULAR);

    const comK6 = particaoSweep(ORIGEM, PARADAS, matriz, 6);
    expect(comK6).toHaveLength(6);
    expect(comK6.every((s) => s.length === 1)).toBe(true);
  });

  it('balances by time, not count: heavy leg pushes the cut', () => {
    // matrix where origin→6 leg is MUCH more expensive than others:
    // the sector containing 6 must have fewer stops than half
    const matriz = matrizSintetica();
    matriz[0][6] = 6000;
    matriz[6][0] = 6000;
    const setores = particaoSweep(ORIGEM, PARADAS, matriz, 2);

    expect(setores).toHaveLength(2);
    expect(setores.flat()).toEqual(ANGULAR);
    // 6 is the 1st stop of the sweep; its sector cannot swallow half
    const setorDo6 = setores.find((s) => s.includes(6))!;
    expect(setorDo6.length).toBeLessThan(3);
  });

  it('no stops or K=0: no sectors', () => {
    expect(particaoSweep(ORIGEM, [], matrizSintetica(), 3)).toEqual([]);
    expect(particaoSweep(ORIGEM, PARADAS, matrizSintetica(), 0)).toEqual([]);
  });
});

describe('sequenciarSetor', () => {
  it('empty sector: origin only, duration 0', () => {
    expect(sequenciarSetor(matrizSintetica(), [])).toEqual({
      sequencia: [0],
      duracaoSeg: 0,
    });
  });

  it('sequence starts at origin and duration includes return to matrix', () => {
    const matriz = matrizSintetica();
    const { sequencia, duracaoSeg } = sequenciarSetor(matriz, [1, 2, 3]);
    expect(sequencia[0]).toBe(0);
    expect(new Set(sequencia).size).toBe(4); // 0 + 3 stops, no repetition
    let soma = 0;
    for (let i = 1; i < sequencia.length; i++) {
      soma += matriz[sequencia[i - 1]][sequencia[i]];
    }
    // business rule: journey ends back at origin
    soma += matriz[sequencia[sequencia.length - 1]][0];
    expect(duracaoSeg).toBe(soma);
  });
});

describe('euclidean matrix (fallback)', () => {
  it('distKm: 1° of longitude at equator ≈ 111 km', () => {
    expect(distKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(
      111.19,
      1,
    );
  });

  it('same point costs 0; 40 km at ~40 km/h = 3600 s', () => {
    const m = matrizEuclidiana([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 0.35977 }, // ~40 km at equator (40/111.19)
    ]);
    expect(m[0][0]).toBe(0);
    expect(m[0][1]).toBeCloseTo(3600, -2);
  });
});
