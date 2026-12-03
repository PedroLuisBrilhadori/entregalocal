/**
 * Pure routing functions (docs/concepcao.md §4): fallback time matrix,
 * nearest-neighbor + 2-opt sequencing and angular sweep partitioning
 * for multi-driver batches. No I/O — directly testable.
 *
 * BUSINESS RULE (2026-11-21, maintainer): every route ENDS WITH A RETURN TO
 * THE MATRIX. Sequencing functions operate in CYCLE by default
 * (`retornar = true`): the returned sequence is [0, p1..pn] and duration/cost
 * includes the final leg pn→0 (0 is not repeated in the array — cost helpers
 * wrap sum; thus the consumer ignores the return when wanting to display it
 * separately).
 */

export type Ponto = { lat: number; lon: number };

/** Equirectangular distance (km) — accurate enough for small towns. */
export function distKm(a: Ponto, b: Ponto): number {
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
export function matrizEuclidiana(pontos: Ponto[]): number[][] {
  return pontos.map((a) =>
    pontos.map((b) => (distKm(a, b) / 40) * 3600),
  );
}

/** Cost of sequence [0, p1..pn]; adds leg pn→0 when `retornar`. */
export function custoSequencia(
  matriz: number[][],
  seq: number[],
  retornar = true,
): number {
  let t = 0;
  for (let i = 1; i < seq.length; i++) t += matriz[seq[i - 1]][seq[i]];
  if (retornar && seq.length > 1) t += matriz[seq[seq.length - 1]][0];
  return t;
}

/** Reverses route[i..k] in-place (2-opt move). */
function inverter(rota: number[], i: number, k: number): void {
  while (i < k) {
    const tmp = rota[i];
    rota[i] = rota[k];
    rota[k] = tmp;
    i++;
    k--;
  }
}

/**
 * Nearest-neighbor + 2-opt sequencing. `matriz` has index 0 = origin
 * (store matrix) and 1..n = stops. With `retornar` (default), 2-opt
 * optimizes the complete CYCLE (including the edge back to origin) — the
 * honest duration of the motoboy's journey.
 */
export function sequenciar(matriz: number[][], retornar = true): number[] {
  const n = matriz.length;
  const naoVisitados = new Set<number>(
    Array.from({ length: n }, (_, i) => i).slice(1),
  );
  const rota = [0];
  while (naoVisitados.size > 0) {
    let melhor = -1;
    let melhorD = Number.POSITIVE_INFINITY;
    for (const j of naoVisitados) {
      if (matriz[rota[rota.length - 1]][j] < melhorD) {
        melhorD = matriz[rota[rota.length - 1]][j];
        melhor = j;
      }
    }
    rota.push(melhor);
    naoVisitados.delete(melhor);
  }

  const m = n; // cycle length = rota.length
  let melhorou = true;
  while (melhorou) {
    melhorou = false;
    // edges (rota[i]→rota[i+1]) and (rota[k]→rota[k+1 mod m]):
    // cycle handles wrap from last stop back to origin
    for (let i = 0; i < m - 1; i++) {
      for (let k = i + 1; k < m; k++) {
        const a = rota[i];
        const b = rota[(i + 1) % m];
        const c = rota[k];
        const dd = rota[(k + 1) % m];
        if (a === dd || b === c) continue; // same edge / adjacent
        const antes = matriz[a][b] + matriz[c][dd];
        const depois = matriz[a][c] + matriz[b][dd];
        if (depois < antes - 1e-9) {
          if (retornar) {
            inverter(rota, i + 1, k); // cycle 2-opt: always valid
          } else {
            // open route: wrap edge does not exist — only accept move
            // that doesn't involve the ghost edge (k+1 == 0)
            if ((k + 1) % m === 0) continue;
            inverter(rota, i + 1, k);
          }
          melhorou = true;
        }
      }
    }
  }
  return rota;
}

export type EstrategiaSequenciamento = 'heuristica' | 'otima';

/**
 * Held-Karp — EXACT dynamic programming (guaranteed optimum). With `retornar`
 * (default) solves classical CYCLE TSP (returning to origin); without it, the
 * open path. O(n²·2ⁿ): instantaneous up to ~13 stops, ceiling of
 * `maxParadas` = 15 (above that falls back to NN+2-opt — a 9 km² town has no
 * backpack larger than that in the pilot).
 *
 * dp[mask][j] = least cost leaving origin, visiting exactly the
 * stops of `mask` and ending at j. Reconstruction via parent table.
 */
export function sequenciarExato(
  matriz: number[][],
  maxParadas = 15,
  retornar = true,
): number[] {
  const n = matriz.length - 1; // nº of stops (index 0 = origin)
  if (n <= 1) return Array.from({ length: n + 1 }, (_, i) => i);
  if (n > maxParadas) return sequenciar(matriz, retornar);

  const total = 1 << n;
  const INF = Number.POSITIVE_INFINITY;
  const dp: Float64Array[] = [];
  const pai: Int8Array[] = [];
  for (let m = 0; m < total; m++) {
    dp.push(new Float64Array(n).fill(INF));
    pai.push(new Int8Array(n).fill(-1));
  }
  for (let j = 0; j < n; j++) dp[1 << j][j] = matriz[0][j + 1];

  for (let mask = 1; mask < total; mask++) {
    for (let j = 0; j < n; j++) {
      if ((mask & (1 << j)) === 0) continue;
      const custo = dp[mask][j];
      if (custo === INF) continue;
      for (let k = 0; k < n; k++) {
        if (mask & (1 << k)) continue;
        const proxima = mask | (1 << k);
        const cand = custo + matriz[j + 1][k + 1];
        if (cand < dp[proxima][k]) {
          dp[proxima][k] = cand;
          pai[proxima][k] = j;
        }
      }
    }
  }

  const full = total - 1;
  let fim = 0;
  let melhor = INF;
  for (let j = 0; j < n; j++) {
    // cycle: adds leg back to origin in terminal choice
    const totalFim = dp[full][j] + (retornar ? matriz[j + 1][0] : 0);
    if (totalFim < melhor) {
      melhor = totalFim;
      fim = j;
    }
  }
  // reconstruction: stops backwards, origin at the front
  const invertida: number[] = [];
  let mask = full;
  let j = fim;
  while (j >= 0) {
    invertida.push(j + 1);
    const anterior = pai[mask][j];
    mask ^= 1 << j;
    j = anterior;
  }
  invertida.push(0);
  return invertida.reverse();
}

/**
 * Sequences a batch sector: sub-matrix [origin + sector stops] →
 * same planning engine (heuristic or Held-Karp). `sector` brings
 * indices 1..n of the COMPLETE matrix; the result returns in these same indices
 * (index 0 = origin at the front). Duration includes return to origin
 * (rule: motoboy always returns to matrix).
 */
export function sequenciarSetor(
  matriz: number[][],
  setor: number[],
  estrategia: EstrategiaSequenciamento = 'heuristica',
  retornar = true,
): { sequencia: number[]; duracaoSeg: number } {
  if (setor.length === 0) {
    return { sequencia: [0], duracaoSeg: 0 };
  }
  const local = [0, ...setor];
  const sub = local.map((a) => local.map((b) => matriz[a][b]));
  const seq =
    estrategia === 'otima'
      ? sequenciarExato(sub, 15, retornar)
      : sequenciar(sub, retornar); // local indices
  const sequencia = seq.map((i) => (i === 0 ? 0 : setor[i - 1]));
  return { sequencia, duracaoSeg: custoSequencia(sub, seq, retornar) };
}

/**
 * Angular sweep partitioning: sorts stops by angle around
 * origin and divides into K CONTIGUOUS sectors balancing estimated time
 * — weight of each stop = duration of leg to previous stop
 * in angular order (stop→stop; first counts origin→stop).
 *
 * Conventions: `matriz` has index 0 = origin and 1..n = stops (same order
 * as `paradas`). Returns min(k, n) sectors (K ≥ n ⇒ one sector per stop),
 * each with indices 1..n in angular order — consecutive sectors are
 * contiguous slices of this order and every stop appears exactly once.
 */
export function particaoSweep(
  origem: Ponto,
  paradas: Ponto[],
  matriz: number[][],
  k: number,
): number[][] {
  const n = paradas.length;
  if (n === 0 || k <= 0) {
    return [];
  }

  const ordem = paradas
    .map((p, i) => ({
      idx: i + 1,
      angulo: Math.atan2(p.lat - origem.lat, p.lon - origem.lon),
    }))
    .sort((a, b) => a.angulo - b.angulo)
    .map((x) => x.idx);

  // K ≥ n: each driver gets at most 1 stop
  if (k >= n) {
    return ordem.map((idx) => [idx]);
  }

  const pesos = ordem.map((idx, j) => matriz[j === 0 ? 0 : ordem[j - 1]][idx]);
  const total = pesos.reduce((s, w) => s + w, 0);
  const alvo = total / k;

  const setores: number[][] = [];
  let atual: number[] = [];
  let acumulado = 0;
  for (let j = 0; j < n; j++) {
    atual.push(ordem[j]);
    acumulado += pesos[j];
    const restantes = n - j - 1; // stops after this one
    const faltando = k - setores.length - 1; // sectors to open beyond current
    // scarcity: closes to guarantee ≥1 stop in each remaining sector
    const escassez = faltando > 0 && restantes === faltando;
    // target: closes upon balancing time, without draining future sectors
    const bateuAlvo =
      acumulado >= alvo && setores.length < k - 1 && restantes > faltando;
    if (escassez || bateuAlvo) {
      setores.push(atual);
      atual = [];
      acumulado = 0;
    }
  }
  if (atual.length > 0) {
    setores.push(atual); // last sector takes what's left
  }
  return setores;
}
