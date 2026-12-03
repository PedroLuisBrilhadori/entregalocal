/**
 * Pure routing functions (docs/architecture-concept.md §4): fallback time matrix,
 * nearest-neighbor + 2-opt sequencing and angular sweep partitioning
 * for multi-courier batches. No I/O — directly testable.
 *
 * BUSINESS RULE (2026-11-21, maintainer): every route ENDS WITH A RETURN TO
 * THE DEPOT. Sequencing functions operate in CYCLE by default
 * (`returnToOrigin = true`): the returned sequence is [0, p1..pn] and duration/cost
 * includes the final leg pn→0 (0 is not repeated in the array — cost helpers
 * wrap sum; thus the consumer ignores the return when wanting to display it
 * separately).
 */

export type Point = { lat: number; lon: number };

/** Equirectangular distance (km) — accurate enough for small towns. */
export function distKm(a: Point, b: Point): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return R * Math.hypot(x, y);
}

/**
 * Fallback time matrix (seconds) when OSRM is down:
 * ~40 km/h urban average in a town of 183 km of residential streets.
 */
export function euclideanMatrix(points: Point[]): number[][] {
  return points.map((a) =>
    points.map((b) => (distKm(a, b) / 40) * 3600),
  );
}

/** Cost of sequence [0, p1..pn]; adds leg pn→0 when `returnToOrigin`. */
export function sequenceCost(
  matrix: number[][],
  seq: number[],
  returnToOrigin = true,
): number {
  let t = 0;
  for (let i = 1; i < seq.length; i++) t += matrix[seq[i - 1]][seq[i]];
  if (returnToOrigin && seq.length > 1) t += matrix[seq[seq.length - 1]][0];
  return t;
}

/** Reverses route[i..k] in-place (2-opt move). */
function reverseSegment(route: number[], i: number, k: number): void {
  while (i < k) {
    const tmp = route[i];
    route[i] = route[k];
    route[k] = tmp;
    i++;
    k--;
  }
}

/**
 * Nearest-neighbor + 2-opt sequencing. `matrix` has index 0 = origin
 * (store depot) and 1..n = stops. With `returnToOrigin` (default), 2-opt
 * optimizes the complete CYCLE (including the edge back to origin) — the
 * honest duration of the courier's journey.
 */
export function sequenceRoute(
  matrix: number[][],
  returnToOrigin = true,
): number[] {
  const n = matrix.length;
  const unvisited = new Set<number>(
    Array.from({ length: n }, (_, i) => i).slice(1),
  );
  const route = [0];
  while (unvisited.size > 0) {
    let best = -1;
    let bestD = Number.POSITIVE_INFINITY;
    for (const j of unvisited) {
      if (matrix[route[route.length - 1]][j] < bestD) {
        bestD = matrix[route[route.length - 1]][j];
        best = j;
      }
    }
    route.push(best);
    unvisited.delete(best);
  }

  const m = n; // cycle length = route.length
  let improved = true;
  while (improved) {
    improved = false;
    // edges (route[i]→route[i+1]) and (route[k]→route[k+1 mod m]):
    // cycle handles wrap from last stop back to origin
    for (let i = 0; i < m - 1; i++) {
      for (let k = i + 1; k < m; k++) {
        const a = route[i];
        const b = route[(i + 1) % m];
        const c = route[k];
        const dd = route[(k + 1) % m];
        if (a === dd || b === c) continue; // same edge / adjacent
        const before = matrix[a][b] + matrix[c][dd];
        const after = matrix[a][c] + matrix[b][dd];
        if (after < before - 1e-9) {
          if (returnToOrigin) {
            reverseSegment(route, i + 1, k); // cycle 2-opt: always valid
          } else {
            // open route: wrap edge does not exist — only accept move
            // that doesn't involve the ghost edge (k+1 == 0)
            if ((k + 1) % m === 0) continue;
            reverseSegment(route, i + 1, k);
          }
          improved = true;
        }
      }
    }
  }
  return route;
}

export type SequencingStrategy = 'heuristic' | 'optimal';

/**
 * Held-Karp — EXACT dynamic programming (guaranteed optimum). With `returnToOrigin`
 * (default) solves classical CYCLE TSP (returning to origin); without it, the
 * open path. O(n²·2ⁿ): instantaneous up to ~13 stops, ceiling of
 * `maxStops` = 15 (above that falls back to NN+2-opt — a 9 km² town has no
 * backpack larger than that in the pilot).
 *
 * dp[mask][j] = least cost leaving origin, visiting exactly the
 * stops of `mask` and ending at j. Reconstruction via parent table.
 */
export function sequenceExact(
  matrix: number[][],
  maxStops = 15,
  returnToOrigin = true,
): number[] {
  const n = matrix.length - 1; // number of stops (index 0 = origin)
  if (n <= 1) return Array.from({ length: n + 1 }, (_, i) => i);
  if (n > maxStops) return sequenceRoute(matrix, returnToOrigin);

  const total = 1 << n;
  const INF = Number.POSITIVE_INFINITY;
  const dp: Float64Array[] = [];
  const parent: Int8Array[] = [];
  for (let m = 0; m < total; m++) {
    dp.push(new Float64Array(n).fill(INF));
    parent.push(new Int8Array(n).fill(-1));
  }
  for (let j = 0; j < n; j++) dp[1 << j][j] = matrix[0][j + 1];

  for (let mask = 1; mask < total; mask++) {
    for (let j = 0; j < n; j++) {
      if ((mask & (1 << j)) === 0) continue;
      const cost = dp[mask][j];
      if (cost === INF) continue;
      for (let k = 0; k < n; k++) {
        if (mask & (1 << k)) continue;
        const nextMask = mask | (1 << k);
        const cand = cost + matrix[j + 1][k + 1];
        if (cand < dp[nextMask][k]) {
          dp[nextMask][k] = cand;
          parent[nextMask][k] = j;
        }
      }
    }
  }

  const full = total - 1;
  let end = 0;
  let best = INF;
  for (let j = 0; j < n; j++) {
    // cycle: adds leg back to origin in terminal choice
    const totalEnd = dp[full][j] + (returnToOrigin ? matrix[j + 1][0] : 0);
    if (totalEnd < best) {
      best = totalEnd;
      end = j;
    }
  }
  // reconstruction: stops backwards, origin at the front
  const reversed: number[] = [];
  let mask = full;
  let j = end;
  while (j >= 0) {
    reversed.push(j + 1);
    const prev = parent[mask][j];
    mask ^= 1 << j;
    j = prev;
  }
  reversed.push(0);
  return reversed.reverse();
}

/**
 * Sequences a batch sector: sub-matrix [origin + sector stops] →
 * same planning engine (heuristic or Held-Karp). `sector` brings
 * indices 1..n of the COMPLETE matrix; the result returns in these same indices
 * (index 0 = origin at the front). Duration includes return to origin
 * (rule: courier always returns to depot).
 */
export function sequenceSector(
  matrix: number[][],
  sector: number[],
  strategy: SequencingStrategy = 'heuristic',
  returnToOrigin = true,
): { sequence: number[]; durationSec: number } {
  if (sector.length === 0) {
    return { sequence: [0], durationSec: 0 };
  }
  const local = [0, ...sector];
  const sub = local.map((a) => local.map((b) => matrix[a][b]));
  const seq =
    strategy === 'optimal'
      ? sequenceExact(sub, 15, returnToOrigin)
      : sequenceRoute(sub, returnToOrigin); // local indices
  const sequence = seq.map((i) => (i === 0 ? 0 : sector[i - 1]));
  return { sequence, durationSec: sequenceCost(sub, seq, returnToOrigin) };
}

/**
 * Angular sweep partitioning: sorts stops by angle around
 * origin and divides into K CONTIGUOUS sectors balancing estimated time
 * — weight of each stop = duration of leg to previous stop
 * in angular order (stop→stop; first counts origin→stop).
 *
 * Conventions: `matrix` has index 0 = origin and 1..n = stops (same order
 * as `stops`). Returns min(k, n) sectors (K ≥ n ⇒ one sector per stop),
 * each with indices 1..n in angular order — consecutive sectors are
 * contiguous slices of this order and every stop appears exactly once.
 */
export function sweepPartition(
  origin: Point,
  stops: Point[],
  matrix: number[][],
  k: number,
): number[][] {
  const n = stops.length;
  if (n === 0 || k <= 0) {
    return [];
  }

  const order = stops
    .map((p, i) => ({
      idx: i + 1,
      angle: Math.atan2(p.lat - origin.lat, p.lon - origin.lon),
    }))
    .sort((a, b) => a.angle - b.angle)
    .map((x) => x.idx);

  // K ≥ n: each courier gets at most 1 stop
  if (k >= n) {
    return order.map((idx) => [idx]);
  }

  const weights = order.map((idx, j) => matrix[j === 0 ? 0 : order[j - 1]][idx]);
  const total = weights.reduce((s, w) => s + w, 0);
  const target = total / k;

  const sectors: number[][] = [];
  let current: number[] = [];
  let accumulated = 0;
  for (let j = 0; j < n; j++) {
    current.push(order[j]);
    accumulated += weights[j];
    const remaining = n - j - 1; // stops after this one
    const needed = k - sectors.length - 1; // sectors to open beyond current
    // scarcity: closes to guarantee ≥1 stop in each remaining sector
    const scarcity = needed > 0 && remaining === needed;
    // target: closes upon balancing time, without draining future sectors
    const hitTarget =
      accumulated >= target && sectors.length < k - 1 && remaining > needed;
    if (scarcity || hitTarget) {
      sectors.push(current);
      current = [];
      accumulated = 0;
    }
  }
  if (current.length > 0) {
    sectors.push(current); // last sector takes what's left
  }
  return sectors;
}
