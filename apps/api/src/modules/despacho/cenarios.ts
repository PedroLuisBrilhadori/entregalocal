/**
 * Decisão de recarga (despacho dinâmico) — FUNÇÃO PURA, sem I/O.
 *
 * Problema (mantenedor, 2026-11-21): um novo pedido ficou pronto na matriz
 * enquanto um motoboy está em rota. Compensa ele desviar à matriz ANTES de
 * terminar a mochila (cenário B), ou o pedido espera o retorno normal dele
 * (cenário A — toda rota termina na matriz)? Outros motoboys também são
 * candidatos (disponível = sem paradas restantes = A ≡ B).
 *
 * Matriz local do candidato (segundos):
 *   [0]            = matriz (loja/origem)
 *   [1]            = posição ATUAL do motoboy (telemetria)
 *   [2..n-2]       = destinos RESTANTES da rota atual
 *   [n-1] (último) = destino do NOVO pedido
 *
 * Unidades: tempos internos em segundos; saídas em minutos.
 */
import { custoSequencia, sequenciar } from '../roteirizacao/sequenciamento';

export interface EntradaCandidato {
  entregadorId: string;
  matriz: number[][];
  /** índices (na matriz local) dos destinos restantes da rota atual */
  restantes: number[];
  /** índice do destino do novo pedido na matriz local */
  novoIdx: number;
  /** segundos até o novo pedido ficar pronto (negativo = já está pronto) */
  prontaEmSeg: number;
  /** nome p/ exibição (opcional) */
  nome?: string;
}

export interface ResultadoCandidato {
  entregadorId: string;
  nome?: string;
  /** B = desvia à matriz agora; A = termina mochila, pega no retorno */
  cenario: 'A' | 'B';
  /** minutos a partir de agora até o NOVO pedido ser entregue */
  entregaNovoEmMin: number;
  /** pior atraso imposto às entregas da mochila atual (min) */
  atrasoMaxAtualMin: number;
  atrasoMedioAtualMin: number;
  /** jornada completa do motoboy até voltar à matriz (min) */
  duracaoTotalMin: number;
  /** sequência proposta do cenário B — índices da matriz local */
  sequenciaB: number[];
  /** score interno (menor = melhor); o agregador marca o recomendado */
  score: number;
}

/**
 * Pesos da decisão — mexer aqui é decisão de produto, não de código:
 * - NOVO: quanto a espera do cliente novo pesa;
 * - ATRASO_MAX: ETA já prometida é compromisso (2x o médio);
 * - JORNADA: tempo total do motoboy (combustível/fadiga) — peso leve.
 */
export const PESOS = {
  NOVO: 1.0,
  ATRASO_MAX: 2.0,
  ATRASO_MEDIO: 1.0,
  JORNADA: 0.1,
} as const;

const MIN = 60; // s → min

/**
 * Avalia UM candidato nos dois cenários e devolve o melhor pelo score.
 * Ambos terminam com o motoboy de volta à matriz (regra do negócio).
 * Empate técnico prefere A (menos mudança em curso, menos risco).
 */
export function avaliarCandidato(c: EntradaCandidato): ResultadoCandidato {
  const { matriz, restantes, novoIdx } = c;
  const pronta = Math.max(0, c.prontaEmSeg);

  // ---------- cenário A: segue o plano; novo sai no próximo retorno ------
  // mochila re-otimizada a partir da posição atual (baseline de chegadas)
  const subA = [1, ...restantes];
  const mA = subA.map((a) => subA.map((b) => matriz[a][b]));
  const seqA = sequenciar(mA, false);
  const custoMochilaA = custoSequencia(mA, seqA, false);
  const ultimaA = seqA[seqA.length - 1];
  const chegadaMatrizA =
    custoMochilaA + (restantes.length > 0 ? matriz[ultimaA][0] : matriz[1][0]);
  const saidaA = Math.max(chegadaMatrizA, pronta); // na matriz, espera o lote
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

  // ---------- cenário B: desvia à matriz AGORA, recarrega, re-otimiza ----
  // pos → matriz → ciclo otimizado de (restantes ∪ novo) → volta à matriz.
  // Sem violação de precedência possível: TODO o ciclo é pós-matriz.
  const subB = [0, ...restantes, novoIdx];
  const mB = subB.map((a) => subB.map((b) => matriz[a][b]));
  const seqB = sequenciar(mB, true); // [0(matriz), ...]
  const idaMatriz = matriz[1][0];
  const esperaB = Math.max(0, pronta - idaMatriz); // chega antes do lote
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

  // atraso das entregas atuais: chegada B (com desvio e espera) vs A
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
 * Agrega candidatos (cada motoboy já avaliado) e devolve o recomendado
 * (menor score). `null` se não há candidatos.
 */
export function recomendar(
  candidatos: ResultadoCandidato[],
): ResultadoCandidato | null {
  if (candidatos.length === 0) return null;
  return [...candidatos].sort((a, b) => a.score - b.score)[0];
}
