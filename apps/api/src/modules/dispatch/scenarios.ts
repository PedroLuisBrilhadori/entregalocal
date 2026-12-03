/**
 * Reload decision (dynamic dispatch) — PURE FUNCTION, no I/O.
 *
 * Problem (maintainer, 2026-11-21): a new order became ready at the store
 * while a courier is on a route. Is it worth it for them to divert to the store BEFORE
 * finishing the backpack (scenario B), or does the order wait for their normal return
 * (scenario A — every route ends at the store)? Other couriers are also
 * candidates (available = no remaining stops = A ≡ B).
 *
 * Candidate's local matrix (seconds):
 *   [0]            = store/origin
 *   [1]            = CURRENT position of the courier (telemetry)
 *   [2..n-2]       = REMAINING destinations of the current route
 *   [n-1] (last)   = destination of the NEW order
 *
 * Units: internal times in seconds; outputs in minutes.
 */
import { sequenceCost, sequenceRoute } from '../routing/sequencing';

export interface CandidateInput {
  courierId: string;
  matrix: number[][];
  /** indices (in the local matrix) of the remaining destinations on the current route */
  remaining: number[];
  /** index of the new order destination in the local matrix */
  newIdx: number;
  /** seconds until the new order is ready (negative = already ready) */
  readyInSec: number;
  /** display name (optional) */
  name?: string;
}

export interface CandidateResult {
  courierId: string;
  name?: string;
  /** B = diverts to store now; A = finishes backpack, picks up on return */
  scenario: 'A' | 'B';
  /** minutes from now until the NEW order is delivered */
  newOrderDeliveryMin: number;
  /** worst delay imposed on deliveries in the current backpack (min) */
  currentMaxDelayMin: number;
  currentAvgDelayMin: number;
  /** courier's full shift until returning to store (min) */
  totalDurationMin: number;
  /** proposed sequence for scenario B — local matrix indices */
  sequenceB: number[];
  /** internal score (lower = better); the aggregator marks the recommended one */
  score: number;
}

/**
 * Decision weights — modifying this is a product decision, not code:
 * - NEW: how much the new customer's wait weighs;
 * - MAX_DELAY: already promised ETA is a commitment (2x the average);
 * - SHIFT: courier's total time (fuel/fatigue) — light weight.
 */
export const WEIGHTS = {
  NEW: 1.0,
  MAX_DELAY: 2.0,
  AVG_DELAY: 1.0,
  SHIFT: 0.1,
} as const;

const MIN = 60; // s → min

/**
 * Evaluates ONE candidate in both scenarios and returns the best by score.
 * Both end with the courier back at the store (business rule).
 * Technical tie prefers A (less ongoing change, less risk).
 */
export function evaluateCandidate(c: CandidateInput): CandidateResult {
  const { matrix, remaining, newIdx } = c;
  const ready = Math.max(0, c.readyInSec);

  // ---------- scenario A: follows plan; new order leaves on next return ------
  // backpack re-optimized from current position (arrival baseline)
  const subA = [1, ...remaining];
  const mA = subA.map((a) => subA.map((b) => matrix[a][b]));
  const seqA = sequenceRoute(mA, false);
  const backpackCostA = sequenceCost(mA, seqA, false);
  const lastA = seqA[seqA.length - 1];
  const depotArrivalA =
    backpackCostA + (remaining.length > 0 ? matrix[lastA][0] : matrix[1][0]);
  const departureA = Math.max(depotArrivalA, ready); // at store, waits for batch
  const newOrderDeliveryA = departureA + matrix[0][newIdx];
  const durationA = newOrderDeliveryA + matrix[newIdx][0];
  const arrivalsA = new Map<number, number>();
  {
    let t = 0;
    for (let i = 1; i < seqA.length; i++) {
      t += mA[seqA[i - 1]][seqA[i]];
      arrivalsA.set(subA[i], t);
    }
  }

  // ---------- scenario B: diverts to store NOW, reloads, re-optimizes ----
  // pos → store → optimized cycle of (remaining ∪ new) → back to store.
  // No precedence violation possible: ENTIRE cycle is post-store.
  const subB = [0, ...remaining, newIdx];
  const mB = subB.map((a) => subB.map((b) => matrix[a][b]));
  const seqB = sequenceRoute(mB, true); // [0(store), ...]
  const toDepot = matrix[1][0];
  const waitB = Math.max(0, ready - toDepot); // arrives before batch
  const cycleB = sequenceCost(mB, seqB, true);
  const durationB = toDepot + waitB + cycleB;
  const arrivalsB = new Map<number, number>();
  {
    let t = toDepot + waitB;
    for (let i = 1; i < seqB.length; i++) {
      t += mB[seqB[i - 1]][seqB[i]];
      arrivalsB.set(subB[seqB[i]], t);
    }
  }
  const newOrderDeliveryB = arrivalsB.get(newIdx) ?? durationB;

  // delay of current deliveries: arrival B (with diversion and wait) vs A
  let maxDelaySec = 0;
  let sumDelaysSec = 0;
  for (const r of remaining) {
    const delay = (arrivalsB.get(r) ?? 0) - (arrivalsA.get(r) ?? 0);
    if (delay > maxDelaySec) maxDelaySec = delay;
    if (delay > 0) sumDelaysSec += delay;
  }

  const resultA: CandidateResult = {
    courierId: c.courierId,
    name: c.name,
    scenario: 'A',
    newOrderDeliveryMin: newOrderDeliveryA / MIN,
    currentMaxDelayMin: 0,
    currentAvgDelayMin: 0,
    totalDurationMin: durationA / MIN,
    sequenceB: [],
    score: 0,
  };
  const resultB: CandidateResult = {
    courierId: c.courierId,
    name: c.name,
    scenario: 'B',
    newOrderDeliveryMin: newOrderDeliveryB / MIN,
    currentMaxDelayMin: maxDelaySec / MIN,
    currentAvgDelayMin:
      remaining.length > 0 ? sumDelaysSec / remaining.length / MIN : 0,
    totalDurationMin: durationB / MIN,
    sequenceB: [1, 0, ...seqB.map((i) => subB[i])],
    score: 0,
  };

  const score = (r: CandidateResult) =>
    WEIGHTS.NEW * r.newOrderDeliveryMin +
    WEIGHTS.MAX_DELAY * r.currentMaxDelayMin +
    WEIGHTS.AVG_DELAY * r.currentAvgDelayMin +
    WEIGHTS.SHIFT * r.totalDurationMin;

  resultA.score = score(resultA);
  resultB.score = score(resultB);
  return resultA.score <= resultB.score ? resultA : resultB;
}

/**
 * Aggregates candidates (each already evaluated courier) and returns the recommended one
 * (lowest score). `null` if there are no candidates.
 */
export function recommend(
  candidates: CandidateResult[],
): CandidateResult | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => a.score - b.score)[0];
}
