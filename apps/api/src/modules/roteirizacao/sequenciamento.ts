/**
 * Funções puras de roteirização (docs/concepcao.md §4): matriz de tempos de
 * fallback, sequenciamento nearest-neighbor + 2-opt e partição por varredura
 * angular (sweep) p/ lotes multi-entregador. Sem I/O — testáveis direto.
 *
 * REGRA DE NEGÓCIO (2026-11-21, mantenedor): toda rota TERMINA COM RETORNO À
 * MATRIZ. As funções de sequenciamento operam em CICLO por padrão
 * (`retornar = true`): a sequência devolvida é [0, p1..pn] e a duração/custo
 * inclui a perna final pn→0 (o 0 não é repetido no array — helpers de custo
 * somam o wrap; assim o consumidor ignora o retorno quando quiser mostrá-lo
 * à parte).
 */

export type Ponto = { lat: number; lon: number };

/** Distância equiretangular (km) — precisa o suficiente p/ cidade pequena. */
export function distKm(a: Ponto, b: Ponto): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return R * Math.hypot(x, y);
}

/**
 * Matriz de tempos (segundos) fallback quando o OSRM está fora:
 * ~40 km/h de média urbana numa cidade de 183 km de ruas residenciais.
 */
export function matrizEuclidiana(pontos: Ponto[]): number[][] {
  return pontos.map((a) =>
    pontos.map((b) => (distKm(a, b) / 40) * 3600),
  );
}

/** Custo da sequência [0, p1..pn]; soma a perna pn→0 quando `retornar`. */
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

/** Inverte in-place rota[i..k] (movimento 2-opt). */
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
 * Sequenciamento nearest-neighbor + 2-opt. `matriz` tem índice 0 = origem
 * (matriz da loja) e 1..n = paradas. Com `retornar` (default), o 2-opt
 * otimiza o CICLO completo (incluindo a aresta de volta à origem) — a
 * duração honesta da jornada do motoboy.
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

  const m = n; // comprimento do ciclo = rota.length
  let melhorou = true;
  while (melhorou) {
    melhorou = false;
    // arestas (rota[i]→rota[i+1]) e (rota[k]→rota[k+1 mod m]):
    // ciclo trata o wrap da última parada de volta à origem
    for (let i = 0; i < m - 1; i++) {
      for (let k = i + 1; k < m; k++) {
        const a = rota[i];
        const b = rota[(i + 1) % m];
        const c = rota[k];
        const dd = rota[(k + 1) % m];
        if (a === dd || b === c) continue; // mesma aresta / adjacente
        const antes = matriz[a][b] + matriz[c][dd];
        const depois = matriz[a][c] + matriz[b][dd];
        if (depois < antes - 1e-9) {
          if (retornar) {
            inverter(rota, i + 1, k); // 2-opt de ciclo: sempre válido
          } else {
            // rota aberta: aresta de wrap não existe — só aceita movimento
            // que não envolva a aresta fantasma (k+1 == 0)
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
 * Held-Karp — programação dinâmica EXATA (ótimo garantido). Com `retornar`
 * (default) resolve o TSP de CICLO clássico (voltar à origem); sem ele, o
 * caminho aberto. O(n²·2ⁿ): instantâneo até ~13 paradas, teto de
 * `maxParadas` = 15 (acima disso cai no NN+2-opt — cidade de 9 km² não tem
 * mochila maior que isso no piloto).
 *
 * dp[mask][j] = menor custo saindo da origem, visitando exatamente as
 * paradas de `mask` e terminando em j. Reconstrução via tabela de pais.
 */
export function sequenciarExato(
  matriz: number[][],
  maxParadas = 15,
  retornar = true,
): number[] {
  const n = matriz.length - 1; // nº de paradas (índice 0 = origem)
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
    // ciclo: acrescenta a perna de volta à origem na escolha do terminal
    const totalFim = dp[full][j] + (retornar ? matriz[j + 1][0] : 0);
    if (totalFim < melhor) {
      melhor = totalFim;
      fim = j;
    }
  }
  // reconstrução: paradas de trás pra frente, origem na frente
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
 * Sequencia um setor do lote: sub-matriz [origem + paradas do setor] →
 * mesmo motor do planejamento (heurística ou Held-Karp). `setor` traz
 * índices 1..n da matriz COMPLETA; o resultado volta nesses mesmos índices
 * (índice 0 = origem na frente). A duração inclui o retorno à origem
 * (regra: motoboy sempre volta à matriz).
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
      : sequenciar(sub, retornar); // índices locais
  const sequencia = seq.map((i) => (i === 0 ? 0 : setor[i - 1]));
  return { sequencia, duracaoSeg: custoSequencia(sub, seq, retornar) };
}

/**
 * Partição por varredura angular (sweep): ordena as paradas por ângulo em
 * torno da origem e divide em K setores CONTÍGUOS equilibrando o tempo
 * estimado — peso de cada parada = duração da perna até a parada anterior
 * na ordem angular (par→par; a primeira conta origem→parada).
 *
 * Convenções: `matriz` tem índice 0 = origem e 1..n = paradas (mesma ordem
 * de `paradas`). Devolve min(k, n) setores (K ≥ n ⇒ um setor por parada),
 * cada um com os índices 1..n na ordem angular — setores consecutivos são
 * fatias contíguas dessa ordem e toda parada aparece exatamente uma vez.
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

  // K ≥ n: cada entregador fica com no máximo 1 parada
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
    const restantes = n - j - 1; // paradas depois desta
    const faltando = k - setores.length - 1; // setores a abrir além do atual
    // escassez: fecha p/ garantir ≥1 parada em cada setor restante
    const escassez = faltando > 0 && restantes === faltando;
    // alvo: fecha ao equilibrar o tempo, sem esvaziar os setores futuros
    const bateuAlvo =
      acumulado >= alvo && setores.length < k - 1 && restantes > faltando;
    if (escassez || bateuAlvo) {
      setores.push(atual);
      atual = [];
      acumulado = 0;
    }
  }
  if (atual.length > 0) {
    setores.push(atual); // último setor leva o que sobrou
  }
  return setores;
}
