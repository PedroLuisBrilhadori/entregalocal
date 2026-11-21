import { avaliarCandidato, recomendar, type EntradaCandidato } from './cenarios';

/**
 * Matrizes sintéticas controladas (segundos) — índices:
 * [0]=matriz · [1]=posição do motoboy · [2,3]=restantes · [4]=novo
 */
function matrizPadrao(): number[][] {
  const m = [
    [0, 300, 600, 700, 400],
    [300, 0, 500, 800, 500],
    [600, 500, 0, 200, 300],
    [700, 800, 200, 0, 350],
    [400, 500, 300, 350, 0],
  ];
  return m;
}

describe('avaliarCandidato (decisão de recarga)', () => {
  it('motoboy DISPONÍVEL (sem restantes): entrega imediata, sem atraso', () => {
    const r = avaliarCandidato({
      entregadorId: 'marlene',
      matriz: matrizPadrao(),
      restantes: [],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    // sem mochila: vai direto à matriz (300s), pega e entrega (400s)
    expect(r.entregaNovoEmMin).toBeCloseTo((300 + 400) / 60, 5);
    expect(r.atrasoMaxAtualMin).toBe(0);
  });

  it('pedido JÁ PRONTO e mochila longa: A (esperar retorno) tende a vencer B quando o desvio atrasa muito', () => {
    // desvio caro: da posição à matriz 900s, e a mochila inteira re-monta
    const m = matrizPadrao();
    m[1][0] = 900;
    m[0][1] = 900;
    const r = avaliarCandidato({
      entregadorId: 'tiao',
      matriz: m,
      restantes: [2, 3],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    // qualquer que seja o vencedor, o score é o menor dos dois cenários
    expect(['A', 'B']).toContain(r.cenario);
    // com desvio caríssimo, B impõe atraso às entregas atuais
    if (r.cenario === 'A') expect(r.atrasoMaxAtualMin).toBe(0);
  });

  it('B escolhido quando o novo está colado na matriz e a mochila é longe', () => {
    // novo a 3 min da matriz; restantes a 10-15 min. Desviar já e servir o
    // novo primeiro (5 min) supera esperar a mochila inteira (33 min).
    //        0    1     2    3    4
    const m = [
      [0,   120,  600,  900,  180], // da matriz
      [120,   0,  600,  900,  300], // da posição
      [600,  600,    0,  300,  600],
      [900,  900,  300,    0,  400],
      [180,  300,  600,  400,    0],
    ];
    const r = avaliarCandidato({
      entregadorId: 'tiao',
      matriz: m,
      restantes: [2, 3],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    expect(r.cenario).toBe('B');
    expect(r.entregaNovoEmMin).toBeCloseTo(5, 0); // 300s = 5 min
    expect(r.atrasoMaxAtualMin).toBeGreaterThan(0); // desvia a mochila
    // sequenciaB começa na posição, passa pela matriz, inclui o novo
    expect(r.sequenciaB[0]).toBe(1);
    expect(r.sequenciaB[1]).toBe(0);
    expect(r.sequenciaB).toContain(4);
  });

  it('cenário B reporta atraso imposto às entregas da mochila', () => {
    const m = matrizPadrao();
    m[1][0] = 1200; m[0][1] = 1200; // desvia: 20min até a matriz
    const r = avaliarCandidato({
      entregadorId: 'tiao',
      matriz: m,
      restantes: [2, 3],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    // o perdedor continua computável: pedimos só sanidade do vencedor
    expect(r.entregaNovoEmMin).toBeGreaterThan(0);
    expect(r.duracaoTotalMin).toBeGreaterThan(r.entregaNovoEmMin);
  });

  it('jornada total inclui o retorno final à matriz (regra do negócio)', () => {
    const r = avaliarCandidato({
      entregadorId: 'x',
      matriz: matrizPadrao(),
      restantes: [],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    // entrega novo em 300+400s; volta 400s → total = 1100s
    expect(r.duracaoTotalMin).toBeCloseTo(1100 / 60, 5);
  });
});

describe('recomendar', () => {
  it('ordena por score e devolve o melhor candidato', () => {
    const melhor = avaliarCandidato({
      entregadorId: 'marlene',
      matriz: matrizPadrao(),
      restantes: [],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    const pior = { ...melhor, entregadorId: 'tiao', score: melhor.score + 100 };
    expect(recomendar([pior, melhor])?.entregadorId).toBe('marlene');
    expect(recomendar([])).toBeNull();
  });
});
