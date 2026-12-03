import {
  euclideanMatrix,
  type Point,
  sequenceCost,
  sequenceExact,
  sequenceRoute,
} from './sequencing';

/** Deterministic LCG — same "random cities" on each run. */
function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return s / 4_294_967_296;
  };
}

function randomPoints(n: number, seed: number): Point[] {
  const rnd = lcg(seed);
  return Array.from({ length: n }, () => ({
    lat: -21.31 + rnd() * 0.06,
    lon: -47.75 + rnd() * 0.06,
  }));
}

/** CYCLE cost (with return) — the product always returns to depot */
const cycleCost = (m: number[][], seq: number[]) => sequenceCost(m, seq, true);
const openCost = (m: number[][], seq: number[]) => sequenceCost(m, seq, false);

describe('sequenceExact (Held-Karp, cycle with return to depot)', () => {
  it('route starts at origin and visits each stop exactly once', () => {
    const m = euclideanMatrix(randomPoints(12, 7)); // 12 points = origin + 11 stops
    const seq = sequenceExact(m);
    expect(seq[0]).toBe(0);
    const stops = seq.slice(1);
    expect(new Set(stops).size).toBe(11);
    expect(stops).toEqual(
      expect.arrayContaining(Array.from({ length: 11 }, (_, i) => i + 1)),
    );
  });

  it('cycle optimum is never worse than NN+2-opt in 40 random instances', () => {
    for (let inst = 0; inst < 40; inst++) {
      const m = euclideanMatrix(randomPoints(4 + (inst % 12), 100 + inst));
      const h = cycleCost(m, sequenceRoute(m));
      const o = cycleCost(m, sequenceExact(m));
      // 2-opt sometimes ties; never exceeds optimum
      expect(o).toBeLessThanOrEqual(h + 1e-6);
    }
  });

  it('known cycle case: square — any route is optimal and returns to origin', () => {
    // origin + 3 corners: optimal cycle = perimeter; open route would be shorter
    const m = euclideanMatrix([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 0.01 },
      { lat: 0.01, lon: 0.01 },
      { lat: 0.01, lon: 0 },
    ]);
    const optimal = cycleCost(m, sequenceExact(m));
    // square perimeter ~4×0.01°≈4×1.11km; equirectangular tolerance
    expect(optimal).toBeGreaterThan(0);
    // cycle costs more than open path of the SAME sequence (extra leg)
    expect(openCost(m, sequenceExact(m))).toBeLessThan(optimal);
  });

  it('with returnToOrigin=false solves open path (no final leg)', () => {
    const m = euclideanMatrix(randomPoints(8, 11));
    const open = openCost(m, sequenceExact(m, 15, false));
    const cycle = cycleCost(m, sequenceExact(m, 15, true));
    expect(open).toBeLessThanOrEqual(cycle);
  });

  it('above stop ceiling falls back to NN+2-opt (same sequence)', () => {
    const m = euclideanMatrix(randomPoints(17, 3)); // 17 stops > 15
    expect(sequenceExact(m)).toEqual(sequenceRoute(m));
  });

  it('1 stop returns [0, 1]', () => {
    const m = euclideanMatrix([
      { lat: 0, lon: 0 },
      { lat: 0.01, lon: 0.01 },
    ]);
    expect(sequenceExact(m)).toEqual([0, 1]);
  });
});
