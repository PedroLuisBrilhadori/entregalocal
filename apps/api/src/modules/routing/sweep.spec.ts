import {
  distKm,
  euclideanMatrix,
  type Point,
  sequenceRoute,
  sequenceSector,
  sweepPartition,
} from './sequencing';

/**
 * Sweep partition tests (multi-courier batch) with synthetic matrix —
 * pure functions, no Nest bootstrap.
 *
 * Geometry: origin at center; 6 stops on axes/diagonals. Angular sweep
 * (atan2(dLat, dLon)) visits in order south(6) → east(1) → northeast(2)
 * → north(3) → northwest(4) → west(5).
 */
const ORIGIN: Point = { lat: 0, lon: 0 };
const STOPS: Point[] = [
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
function syntheticMatrix(): number[][] {
  const points = [ORIGIN, ...STOPS];
  const man = (a: Point, b: Point) =>
    Math.abs(a.lat - b.lat) + Math.abs(a.lon - b.lon);
  return points.map((a, i) =>
    points.map((b, j) =>
      i === j ? 0 : man(a, b) * 60 + ((i * 7 + j * 13) % 11),
    ),
  );
}

describe('sweepPartition', () => {
  it('K=2: every order appears exactly once, in contiguous sectors', () => {
    const sectors = sweepPartition(ORIGIN, STOPS, syntheticMatrix(), 2);

    expect(sectors).toHaveLength(2);
    expect(sectors.every((s) => s.length >= 1)).toBe(true);

    // contiguous + total coverage: the sectors, in order, reconstruct the
    // sliced angular sweep without leftovers or repetitions
    expect(sectors.flat()).toEqual(ANGULAR);

    // every order (index 1..6) exactly 1 time
    const count = new Set(sectors.flat());
    expect(count.size).toBe(6);
    for (let i = 1; i <= 6; i++) expect(count.has(i)).toBe(true);
  });

  it('K=3 in 6 points: 3 contiguous sectors covering everything', () => {
    const sectors = sweepPartition(ORIGIN, STOPS, syntheticMatrix(), 3);
    expect(sectors).toHaveLength(3);
    expect(sectors.flat()).toEqual(ANGULAR);
  });

  it('K=1: single sector sequences equal to simple sequenceRoute', () => {
    const matrix = syntheticMatrix();
    const sectors = sweepPartition(ORIGIN, STOPS, matrix, 1);

    expect(sectors).toHaveLength(1);
    expect(sectors[0]).toEqual(ANGULAR);

    const { sequence } = sequenceSector(matrix, sectors[0]);
    expect(sequence).toEqual(sequenceRoute(matrix));
  });

  it('K >= number of orders: each sector gets at most 1 stop', () => {
    const matrix = syntheticMatrix();

    const withK8 = sweepPartition(ORIGIN, STOPS, matrix, 8);
    expect(withK8).toHaveLength(6); // only 6 orders exist
    expect(withK8.every((s) => s.length === 1)).toBe(true);
    expect(withK8.flat()).toEqual(ANGULAR);

    const withK6 = sweepPartition(ORIGIN, STOPS, matrix, 6);
    expect(withK6).toHaveLength(6);
    expect(withK6.every((s) => s.length === 1)).toBe(true);
  });

  it('balances by time, not count: heavy leg pushes the cut', () => {
    // matrix where origin→6 leg is MUCH more expensive than others:
    // the sector containing 6 must have fewer stops than half
    const matrix = syntheticMatrix();
    matrix[0][6] = 6000;
    matrix[6][0] = 6000;
    const sectors = sweepPartition(ORIGIN, STOPS, matrix, 2);

    expect(sectors).toHaveLength(2);
    expect(sectors.flat()).toEqual(ANGULAR);
    // 6 is the 1st stop of the sweep; its sector cannot swallow half
    const sectorOf6 = sectors.find((s) => s.includes(6))!;
    expect(sectorOf6.length).toBeLessThan(3);
  });

  it('no stops or K=0: no sectors', () => {
    expect(sweepPartition(ORIGIN, [], syntheticMatrix(), 3)).toEqual([]);
    expect(sweepPartition(ORIGIN, STOPS, syntheticMatrix(), 0)).toEqual([]);
  });
});

describe('sequenceSector', () => {
  it('empty sector: origin only, duration 0', () => {
    expect(sequenceSector(syntheticMatrix(), [])).toEqual({
      sequence: [0],
      durationSec: 0,
    });
  });

  it('sequence starts at origin and duration includes return to depot', () => {
    const matrix = syntheticMatrix();
    const { sequence, durationSec } = sequenceSector(matrix, [1, 2, 3]);
    expect(sequence[0]).toBe(0);
    expect(new Set(sequence).size).toBe(4); // 0 + 3 stops, no repetition
    let sum = 0;
    for (let i = 1; i < sequence.length; i++) {
      sum += matrix[sequence[i - 1]][sequence[i]];
    }
    // business rule: journey ends back at origin
    sum += matrix[sequence[sequence.length - 1]][0];
    expect(durationSec).toBe(sum);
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
    const m = euclideanMatrix([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 0.35977 }, // ~40 km at equator (40/111.19)
    ]);
    expect(m[0][0]).toBe(0);
    expect(m[0][1]).toBeCloseTo(3600, -2);
  });
});
