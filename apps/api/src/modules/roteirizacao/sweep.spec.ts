import {
  distKm,
  matrizEuclidiana,
  particaoSweep,
  sequenciar,
  sequenciarSetor,
  type Ponto,
} from './sequenciamento';

/**
 * Testes da partição sweep (lote multi-entregador) com matriz sintética —
 * funções puras, sem bootstrap do Nest.
 *
 * Geometria: origem no centro; 6 paradas nos eixos/diagonais. A varredura
 * angular (atan2(dLat, dLon)) visita na ordem sul(6) → leste(1) → nordeste(2)
 * → norte(3) → noroeste(4) → oeste(5).
 */
const ORIGEM: Ponto = { lat: 0, lon: 0 };
const PARADAS: Ponto[] = [
  { lat: 0, lon: 1 }, // índice 1 — leste, ângulo 0
  { lat: 1, lon: 1 }, // índice 2 — nordeste, π/4
  { lat: 1, lon: 0 }, // índice 3 — norte, π/2
  { lat: 1, lon: -1 }, // índice 4 — noroeste, 3π/4
  { lat: 0, lon: -1 }, // índice 5 — oeste, π
  { lat: -1, lon: 0 }, // índice 6 — sul, -π/2
];

/** ordem esperada da varredura angular (índices da matriz) */
const ANGULAR = [6, 1, 2, 3, 4, 5];

/**
 * Matriz sintética: manhattan×60s + perturbação determinística (i·7 + j·13
 * mod 11) p/ quebrar empates — sem empates o NN+2-opt é determinístico e o
 * setor único tem que bater com o sequenciar direto.
 */
function matrizSintetica(): number[][] {
  const pontos = [ORIGEM, ...PARADAS];
  const man = (a: Ponto, b: Ponto) =>
    Math.abs(a.lat - b.lat) + Math.abs(a.lon - b.lon);
  return pontos.map((a, i) =>
    pontos.map((b, j) =>
      i === j ? 0 : man(a, b) * 60 + ((i * 7 + j * 13) % 11),
    ),
  );
}

describe('particaoSweep', () => {
  it('K=2: todo pedido aparece exatamente 1 vez, em setores contíguos', () => {
    const setores = particaoSweep(ORIGEM, PARADAS, matrizSintetica(), 2);

    expect(setores).toHaveLength(2);
    expect(setores.every((s) => s.length >= 1)).toBe(true);

    // contiguos + cobertura total: os setores, na ordem, reconstroem a
    // varredura angular fatiada sem sobras nem repetições
    expect(setores.flat()).toEqual(ANGULAR);

    // todo pedido (índice 1..6) exatamente 1 vez
    const contagem = new Set(setores.flat());
    expect(contagem.size).toBe(6);
    for (let i = 1; i <= 6; i++) expect(contagem.has(i)).toBe(true);
  });

  it('K=3 em 6 pontos: 3 setores contíguos cobrindo tudo', () => {
    const setores = particaoSweep(ORIGEM, PARADAS, matrizSintetica(), 3);
    expect(setores).toHaveLength(3);
    expect(setores.flat()).toEqual(ANGULAR);
  });

  it('K=1: o setor único sequencia igual ao sequenciar simples', () => {
    const matriz = matrizSintetica();
    const setores = particaoSweep(ORIGEM, PARADAS, matriz, 1);

    expect(setores).toHaveLength(1);
    expect(setores[0]).toEqual(ANGULAR);

    const { sequencia } = sequenciarSetor(matriz, setores[0]);
    expect(sequencia).toEqual(sequenciar(matriz));
  });

  it('K >= nº de pedidos: cada setor fica com no máximo 1 parada', () => {
    const matriz = matrizSintetica();

    const comK8 = particaoSweep(ORIGEM, PARADAS, matriz, 8);
    expect(comK8).toHaveLength(6); // só existem 6 pedidos
    expect(comK8.every((s) => s.length === 1)).toBe(true);
    expect(comK8.flat()).toEqual(ANGULAR);

    const comK6 = particaoSweep(ORIGEM, PARADAS, matriz, 6);
    expect(comK6).toHaveLength(6);
    expect(comK6.every((s) => s.length === 1)).toBe(true);
  });

  it('equilibra por tempo, não por contagem: perna pesada empurra o corte', () => {
    // matriz em que a perna origem→6 é MUITO mais cara que as demais:
    // o setor que contém 6 deve ficar com menos paradas que metade
    const matriz = matrizSintetica();
    matriz[0][6] = 6000;
    matriz[6][0] = 6000;
    const setores = particaoSweep(ORIGEM, PARADAS, matriz, 2);

    expect(setores).toHaveLength(2);
    expect(setores.flat()).toEqual(ANGULAR);
    // 6 é a 1ª parada da varredura; seu setor não pode engolir a metade
    const setorDo6 = setores.find((s) => s.includes(6))!;
    expect(setorDo6.length).toBeLessThan(3);
  });

  it('sem paradas ou K=0: nenhum setor', () => {
    expect(particaoSweep(ORIGEM, [], matrizSintetica(), 3)).toEqual([]);
    expect(particaoSweep(ORIGEM, PARADAS, matrizSintetica(), 0)).toEqual([]);
  });
});

describe('sequenciarSetor', () => {
  it('setor vazio: só a origem, duração 0', () => {
    expect(sequenciarSetor(matrizSintetica(), [])).toEqual({
      sequencia: [0],
      duracaoSeg: 0,
    });
  });

  it('sequência começa na origem e a duração inclui o retorno à matriz', () => {
    const matriz = matrizSintetica();
    const { sequencia, duracaoSeg } = sequenciarSetor(matriz, [1, 2, 3]);
    expect(sequencia[0]).toBe(0);
    expect(new Set(sequencia).size).toBe(4); // 0 + 3 paradas, sem repetição
    let soma = 0;
    for (let i = 1; i < sequencia.length; i++) {
      soma += matriz[sequencia[i - 1]][sequencia[i]];
    }
    // regra do negócio: jornada termina de volta na origem
    soma += matriz[sequencia[sequencia.length - 1]][0];
    expect(duracaoSeg).toBe(soma);
  });
});

describe('matriz euclidiana (fallback)', () => {
  it('distKm: 1° de longitude no equador ≈ 111 km', () => {
    expect(distKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(
      111.19,
      1,
    );
  });

  it('mesmo ponto custa 0; 40 km a ~40 km/h = 3600 s', () => {
    const m = matrizEuclidiana([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 0.35977 }, // ~40 km no equador (40/111.19)
    ]);
    expect(m[0][0]).toBe(0);
    expect(m[0][1]).toBeCloseTo(3600, -2);
  });
});
