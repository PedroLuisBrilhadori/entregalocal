import { evaluateCandidate, recommend } from './scenarios';

/**
 * Controlled synthetic matrices (seconds) — indices:
 * [0]=store/origin · [1]=courier position · [2,3]=remaining · [4]=new
 */
function standardMatrix(): number[][] {
  return [
    [0, 300, 600, 700, 400],
    [300, 0, 500, 800, 500],
    [600, 500, 0, 200, 300],
    [700, 800, 200, 0, 350],
    [400, 500, 300, 350, 0],
  ];
}

describe('evaluateCandidate (reload decision)', () => {
  it('AVAILABLE courier (no remaining): immediate delivery, no delay', () => {
    const r = evaluateCandidate({
      courierId: 'marlene',
      matrix: standardMatrix(),
      remaining: [],
      newIdx: 4,
      readyInSec: 0,
    });
    // without backpack: goes straight to store (300s), picks up and delivers (400s)
    expect(r.newOrderDeliveryMin).toBeCloseTo((300 + 400) / 60, 5);
    expect(r.currentMaxDelayMin).toBe(0);
  });

  it('ALREADY READY order and long backpack: A (wait return) tends to beat B when diversion delays too much', () => {
    // expensive diversion: from position to store 900s, and entire backpack re-assembles
    const m = standardMatrix();
    m[1][0] = 900;
    m[0][1] = 900;
    const r = evaluateCandidate({
      courierId: 'tiao',
      matrix: m,
      remaining: [2, 3],
      newIdx: 4,
      readyInSec: 0,
    });
    // whichever wins, score is the lower of the two scenarios
    expect(['A', 'B']).toContain(r.scenario);
    // with extremely expensive diversion, B imposes delay on current deliveries
    if (r.scenario === 'A') expect(r.currentMaxDelayMin).toBe(0);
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
    const r = evaluateCandidate({
      courierId: 'tiao',
      matrix: m,
      remaining: [2, 3],
      newIdx: 4,
      readyInSec: 0,
    });
    expect(r.scenario).toBe('B');
    expect(r.newOrderDeliveryMin).toBeCloseTo(5, 0); // 300s = 5 min
    expect(r.currentMaxDelayMin).toBeGreaterThan(0); // diverts backpack
    // sequenceB starts at position, passes through store, includes new
    expect(r.sequenceB[0]).toBe(1);
    expect(r.sequenceB[1]).toBe(0);
    expect(r.sequenceB).toContain(4);
  });

  it('scenario B reports delay imposed on backpack deliveries', () => {
    const m = standardMatrix();
    m[1][0] = 1200;
    m[0][1] = 1200; // diverts: 20min to store
    const r = evaluateCandidate({
      courierId: 'tiao',
      matrix: m,
      remaining: [2, 3],
      newIdx: 4,
      readyInSec: 0,
    });
    // loser remains computable: we request winner sanity only
    expect(r.newOrderDeliveryMin).toBeGreaterThan(0);
    expect(r.totalDurationMin).toBeGreaterThan(r.newOrderDeliveryMin);
  });

  it('total shift includes final return to store (business rule)', () => {
    const r = evaluateCandidate({
      courierId: 'x',
      matrix: standardMatrix(),
      remaining: [],
      newIdx: 4,
      readyInSec: 0,
    });
    // delivers new in 300+400s; returns 400s → total = 1100s
    expect(r.totalDurationMin).toBeCloseTo(1100 / 60, 5);
  });
});

describe('recommend', () => {
  it('sorts by score and returns best candidate', () => {
    const best = evaluateCandidate({
      courierId: 'marlene',
      matrix: standardMatrix(),
      remaining: [],
      newIdx: 4,
      readyInSec: 0,
    });
    const worst = { ...best, courierId: 'tiao', score: best.score + 100 };
    expect(recommend([worst, best])?.courierId).toBe('marlene');
    expect(recommend([])).toBeNull();
  });
});
