/**
 * Reload decision (dynamic dispatch) — PURE FUNCTION, no I/O.
 *
 * Problem (maintainer, 2026-11-21): a new order became ready at the store
 * while a delivery person is on a route. Is it worth it for them to divert to the store BEFORE
 * finishing the backpack (scenario B), or does the order wait for their normal return
 * (scenario A — every route ends at the store)? Other delivery personnel are also
 * candidates (available = no remaining stops = A ≡ B).
 *
 * Candidate's local matrix (seconds):
 *   [0]            = store/origin
 *   [1]            = CURRENT position of the delivery person (telemetry)
 *   [2..n-2]       = REMAINING destinations of the current route
 *   [n-1] (last)   = destination of the NEW order
 *
 * Units: internal times in seconds; outputs in minutes.
 */
import { custoSequencia, sequenciar } from '../roteirizacao/sequenciamento';

export interface EntradaCandidato {
  entregadorId: string;
  matriz: number[][];
  /** indices (in the local matrix) of the remaining destinations on the current route */
  restantes: number[];
  /** index of the new order destination in the local matrix */
  novoIdx: number;
  /** seconds until the new order is ready (negative = already ready) */
  prontaEmSeg: number;
  /** display name (optional) */
  nome?: string;
}

export interface ResultadoCandidato {
  entregadorId: string;
  nome?: string;
  /** B = diverts to store now; A = finishes backpack, picks up on return */
  cenario: 'A' | 'B';
  /** minutes from now until the NEW order is delivered */
  entregaNovoEmMin: number;
  /** worst delay imposed on deliveries in the current backpack (min) */
  atrasoMaxAtualMin: number;
  atrasoMedioAtualMin: number;
  /** courier's full shift until returning to store (min) */
  duracaoTotalMin: number;
  /** proposed sequence for scenario B — local matrix indices */
  sequenciaB: number[];
  /** internal score (lower = better); the aggregator marks the recommended one */
  score: number;
}

/**
 * Decision weights — modifying this is a product decision, not code:
 * - NOVO: how much the new customer's wait weighs;
 * - ATRASO_MAX: already promised ETA is a commitment (2x the average);
 * - JORNADA: delivery person's total time (fuel/fatigue) — light weight.
 */
export const PESOS = {
  NOVO: 1.0,
  ATRASO_MAX: 2.0,
  ATRASO_MEDIO: 1.0,
  JORNADA: 0.1,
} as const;

const MIN = 60; // s → min

/**
 * Evaluates ONE candidate in both scenarios and returns the best by score.
 * Both end with the delivery person back at the store (business rule).
 * Technical tie prefers A (less ongoing change, less risk).
 */
export function avaliarCandidato(c: EntradaCandidato): ResultadoCandidato {
  const { matriz, restantes, novoIdx } = c;
  const pronta = Math.max(0, c.prontaEmSeg);

  // ---------- scenario A: follows plan; new order leaves on next return ------
  // backpack re-optimized from current position (arrival baseline)
  const subA = [1, ...restantes];
  const mA = subA.map((a) => subA.map((b) => matriz[a][b]));
  const seqA = sequenciar(mA, false);
  const custoMochilaA = custoSequencia(mA, seqA, false);
  const ultimaA = seqA[seqA.length - 1];
  const chegadaMatrizA =
    custoMochilaA + (restantes.length > 0 ? matriz[ultimaA][0] : matriz[1][0]);
  const saidaA = Math.max(chegadaMatrizA, pronta); // at store, waits for batch
  const entregaNovoA = saidaA + matriz[0][novoIdx];
  const duracaoA = entregaNovoA + matriz[novoIdx][0];
  const chegadasA = new Map<number, number>();
  {
    let t = 0;
    for (let i = 1; i < seqA.length; i++) {
      t += mA[seqA[i - 1]][seqA[i]];
      chegadasA.set(subA[i], t);
    }
  }

  // ---------- scenario B: diverts to store NOW, reloads, re-optimizes ----
  // pos → store → optimized cycle of (remaining ∪ new) → back to store.
  // No precedence violation possible: ENTIRE cycle is post-store.
  const subB = [0, ...restantes, novoIdx];
  const mB = subB.map((a) => subB.map((b) => matriz[a][b]));
  const seqB = sequenciar(mB, true); // [0(store), ...]
  const idaMatriz = matriz[1][0];
  const esperaB = Math.max(0, pronta - idaMatriz); // arrives before batch
  const cicloB = custoSequencia(mB, seqB, true);
  const duracaoB = idaMatriz + esperaB + cicloB;
  const chegadasB = new Map<number, number>();
  {
    let t = idaMatriz + esperaB;
    for (let i = 1; i < seqB.length; i++) {
      t += mB[seqB[i - 1]][seqB[i]];
      chegadasB.set(subB[seqB[i]], t);
    }
  }
  const entregaNovoB = chegadasB.get(novoIdx) ?? duracaoB;

  // delay of current deliveries: arrival B (with diversion and wait) vs A
  let atrasoMaxSeg = 0;
  let somaAtrasosSeg = 0;
  for (const r of restantes) {
    const atraso = (chegadasB.get(r) ?? 0) - (chegadasA.get(r) ?? 0);
    if (atraso > atrasoMaxSeg) atrasoMaxSeg = atraso;
    if (atraso > 0) somaAtrasosSeg += atraso;
  }

  const resultadoA: ResultadoCandidato = {
    entregadorId: c.entregadorId,
    nome: c.nome,
    cenario: 'A',
    entregaNovoEmMin: entregaNovoA / MIN,
    atrasoMaxAtualMin: 0,
    atrasoMedioAtualMin: 0,
    duracaoTotalMin: duracaoA / MIN,
    sequenciaB: [],
    score: 0,
  };
  const resultadoB: ResultadoCandidato = {
    entregadorId: c.entregadorId,
    nome: c.nome,
    cenario: 'B',
    entregaNovoEmMin: entregaNovoB / MIN,
    atrasoMaxAtualMin: atrasoMaxSeg / MIN,
    atrasoMedioAtualMin:
      restantes.length > 0 ? somaAtrasosSeg / restantes.length / MIN : 0,
    duracaoTotalMin: duracaoB / MIN,
    sequenciaB: [1, 0, ...seqB.map((i) => subB[i])],
    score: 0,
  };

  const score = (r: ResultadoCandidato) =>
    PESOS.NOVO * r.entregaNovoEmMin +
    PESOS.ATRASO_MAX * r.atrasoMaxAtualMin +
    PESOS.ATRASO_MEDIO * r.atrasoMedioAtualMin +
    PESOS.JORNADA * r.duracaoTotalMin;

  resultadoA.score = score(resultadoA);
  resultadoB.score = score(resultadoB);
  return resultadoA.score <= resultadoB.score ? resultadoA : resultadoB;
}

/**
 * Aggregates candidates (each already evaluated delivery person) and returns the recommended one
 * (lowest score). `null` if there are no candidates.
 */
export function recomendar(
  candidatos: ResultadoCandidato[],
): ResultadoCandidato | null {
  if (candidatos.length === 0) return null;
  return [...candidatos].sort((a, b) => a.score - b.score)[0];
}
