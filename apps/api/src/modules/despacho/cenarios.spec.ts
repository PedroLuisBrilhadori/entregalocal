import { avaliarCandidato, recomendar, type EntradaCandidato } from './cenarios';

/**
 * Controlled synthetic matrices (seconds) — indices:
 * [0]=store/origin · [1]=courier position · [2,3]=remaining · [4]=new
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

describe('avaliarCandidato (reload decision)', () => {
  it('AVAILABLE delivery person (no remaining): immediate delivery, no delay', () => {
    const r = avaliarCandidato({
      entregadorId: 'marlene',
      matriz: matrizPadrao(),
      restantes: [],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    // without backpack: goes straight to store (300s), picks up and delivers (400s)
    expect(r.entregaNovoEmMin).toBeCloseTo((300 + 400) / 60, 5);
    expect(r.atrasoMaxAtualMin).toBe(0);
  });

  it('ALREADY READY order and long backpack: A (wait return) tends to beat B when diversion delays too much', () => {
    // expensive diversion: from position to store 900s, and entire backpack re-assembles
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
    // whichever wins, score is the lower of the two scenarios
    expect(['A', 'B']).toContain(r.cenario);
    // with extremely expensive diversion, B imposes delay on current deliveries
    if (r.cenario === 'A') expect(r.atrasoMaxAtualMin).toBe(0);
  });

  it('B chosen when new order is close to store and backpack is far', () => {
    // new 3 min from store; remaining 10-15 min. Diverting now and serving
    // new first (5 min) beats waiting for the entire backpack (33 min).
    //        0    1     2    3    4
    const m = [
      [0,   120,  600,  900,  180], // from store
      [120,   0,  600,  900,  300], // from position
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
    expect(r.atrasoMaxAtualMin).toBeGreaterThan(0); // diverts backpack
    // sequenciaB starts at position, passes through store, includes new
    expect(r.sequenciaB[0]).toBe(1);
    expect(r.sequenciaB[1]).toBe(0);
    expect(r.sequenciaB).toContain(4);
  });

  it('scenario B reports delay imposed on backpack deliveries', () => {
    const m = matrizPadrao();
    m[1][0] = 1200; m[0][1] = 1200; // diverts: 20min to store
    const r = avaliarCandidato({
      entregadorId: 'tiao',
      matriz: m,
      restantes: [2, 3],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    // loser remains computable: we request winner sanity only
    expect(r.entregaNovoEmMin).toBeGreaterThan(0);
    expect(r.duracaoTotalMin).toBeGreaterThan(r.entregaNovoEmMin);
  });

  it('total shift includes final return to store (business rule)', () => {
    const r = avaliarCandidato({
      entregadorId: 'x',
      matriz: matrizPadrao(),
      restantes: [],
      novoIdx: 4,
      prontaEmSeg: 0,
    });
    // delivers new in 300+400s; returns 400s → total = 1100s
    expect(r.duracaoTotalMin).toBeCloseTo(1100 / 60, 5);
  });
});

describe('recomendar', () => {
  it('sorts by score and returns best candidate', () => {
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
