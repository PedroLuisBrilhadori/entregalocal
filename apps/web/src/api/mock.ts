import type { Entregador, Pedido, PedidoStatus } from './types';

/**
 * Dados de demonstração de Cravinhos/SP. Servem como `placeholderData` do
 * react-query e como fallback quando a API está offline — a UI nunca quebra
 * sem backend (piloto roda muito tempo sem API no ar).
 */

export const EMPRESA_DEMO_NOME = 'Padaria Pão Quente';

/** Forma da rota exibida no mapa — contrato definitivo da API ainda aberto
 *  (endpoint de roteirização em `apps/api/src/modules/roteirizacao`). */
export interface RotaParadaDemo {
  ordem: number;
  pedidoId: string;
  clienteNome: string;
  enderecoTexto: string;
  status: PedidoStatus;
  lat: number;
  lon: number;
}

export interface RotaDemo {
  id: string;
  empresaId: string;
  entregadorId: string;
  entregadorNome: string;
  status: 'planejada' | 'em_andamento' | 'concluida';
  partidaNome: string;
  partidaLat: number;
  partidaLon: number;
  /** Sequência [lon, lat] (GeoJSON) da polilinha da rota. */
  coordenadas: [number, number][];
  paradas: RotaParadaDemo[];
}

/** Nível de bateria mais recente por entregador (viria da telemetria). */
export interface BateriaEntregador {
  entregadorId: string;
  nome: string;
  nivelBateria: number;
}

/** Tempo médio por entrega em Cravinhos (mock — a API ainda não expõe). */
export const MOCK_TEMPO_MEDIO_MIN = 24;

export const EMPRESA_ID = '00000000-0000-4000-8000-000000000001';
export const ROTA_DEMO_ID = '11111111-1111-4111-8111-111111111111';

const ENTREGADORES_IDS = {
  marcos: '44444444-4444-4444-8444-444444444444',
  juliana: '55555555-5555-4555-8555-555555555555',
  rafael: '66666666-6666-4666-8666-666666666666',
  douglas: '77777777-7777-4777-8777-777777777777',
};

/** Data ISO de hoje com hora/minuto fixos (mantém os mocks sempre "frescos"). */
function hoje(hora: number, minuto: number): string {
  const d = new Date();
  d.setHours(hora, minuto, 0, 0);
  return d.toISOString();
}

function ontem(hora: number, minuto: number): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(hora, minuto, 0, 0);
  return d.toISOString();
}

export const mockEntregadores: Entregador[] = [
  {
    id: ENTREGADORES_IDS.juliana,
    nome: 'Juliana Ferreira',
    telefone: '(16) 99812-4471',
    veiculo: 'moto',
    status: 'em_rota',
    consentimentoLocalizacao: true,
  },
  {
    id: ENTREGADORES_IDS.marcos,
    nome: 'Marcos Oliveira',
    telefone: '(16) 99643-2098',
    veiculo: 'moto',
    status: 'disponivel',
    consentimentoLocalizacao: true,
  },
  {
    id: ENTREGADORES_IDS.rafael,
    nome: 'Rafael Santos',
    telefone: '(16) 99771-8334',
    veiculo: 'bicicleta',
    status: 'disponivel',
    consentimentoLocalizacao: true,
  },
  {
    id: ENTREGADORES_IDS.douglas,
    nome: 'Douglas Lima',
    telefone: '(16) 99458-1120',
    veiculo: 'carro',
    status: 'offline',
    consentimentoLocalizacao: false,
  },
];

export const mockBaterias: BateriaEntregador[] = [
  { entregadorId: ENTREGADORES_IDS.juliana, nome: 'Juliana Ferreira', nivelBateria: 64 },
  { entregadorId: ENTREGADORES_IDS.marcos, nome: 'Marcos Oliveira', nivelBateria: 87 },
  { entregadorId: ENTREGADORES_IDS.rafael, nome: 'Rafael Santos', nivelBateria: 91 },
  { entregadorId: ENTREGADORES_IDS.douglas, nome: 'Douglas Lima', nivelBateria: 100 },
];

export const mockPedidos: Pedido[] = [
  {
    id: 'a1b2c3d4-0001-4001-8001-000000000001',
    empresaId: EMPRESA_ID,
    clienteNome: 'Dona Marta',
    clienteTelefone: '(16) 99123-4567',
    enderecoTexto: 'Rua Sete de Setembro, 120 - Centro',
    lat: -21.3405,
    lon: -47.7295,
    valorCobrar: 25.9,
    obs: 'Pão de forma e 2 pães de queijo',
    status: 'entregue',
    rotaId: ROTA_DEMO_ID,
    entregadorId: ENTREGADORES_IDS.juliana,
    createdAt: hoje(9, 12),
  },
  {
    id: 'a1b2c3d4-0002-4002-8002-000000000002',
    empresaId: EMPRESA_ID,
    clienteNome: 'Antônio Ribeiro',
    clienteTelefone: '(16) 99234-5678',
    enderecoTexto: 'Rua Barão do Rio Branco, 45 - Centro',
    lat: -21.3388,
    lon: -47.7332,
    valorCobrar: 42.0,
    obs: null,
    status: 'entregue',
    rotaId: ROTA_DEMO_ID,
    entregadorId: ENTREGADORES_IDS.juliana,
    createdAt: hoje(9, 15),
  },
  {
    id: 'a1b2c3d4-0003-4003-8003-000000000003',
    empresaId: EMPRESA_ID,
    clienteNome: 'Cida Rocha',
    clienteTelefone: '(16) 99345-6789',
    enderecoTexto: 'Rua Prudente de Moraes, 210 - Centro',
    lat: -21.3431,
    lon: -47.735,
    valorCobrar: 18.5,
    obs: 'Troco para R$ 20,00',
    status: 'entregue',
    rotaId: ROTA_DEMO_ID,
    entregadorId: ENTREGADORES_IDS.juliana,
    createdAt: hoje(9, 31),
  },
  {
    id: 'a1b2c3d4-0004-4004-8004-000000000004',
    empresaId: EMPRESA_ID,
    clienteNome: 'João Baptista',
    clienteTelefone: '(16) 99456-7890',
    enderecoTexto: 'Rua Nove de Julho, 33 - Vila Xavier',
    lat: -21.3452,
    lon: -47.7322,
    valorCobrar: 67.9,
    obs: null,
    status: 'a_caminho',
    rotaId: ROTA_DEMO_ID,
    entregadorId: ENTREGADORES_IDS.juliana,
    createdAt: hoje(10, 5),
  },
  {
    id: 'a1b2c3d4-0005-4005-8005-000000000005',
    empresaId: EMPRESA_ID,
    clienteNome: 'Terezinha Souza',
    clienteTelefone: '(16) 99567-8901',
    enderecoTexto: 'Rua Rui Barbosa, 512 - Jardim América',
    lat: -21.3447,
    lon: -47.7279,
    valorCobrar: 33.0,
    obs: 'Entregar na portaria dos fundos',
    status: 'a_caminho',
    rotaId: ROTA_DEMO_ID,
    entregadorId: ENTREGADORES_IDS.juliana,
    createdAt: hoje(10, 18),
  },
  {
    id: 'a1b2c3d4-0006-4006-8006-000000000006',
    empresaId: EMPRESA_ID,
    clienteNome: 'Carlos Eduardo',
    clienteTelefone: '(16) 99678-9012',
    enderecoTexto: 'Rua XV de Novembro, 78 - Centro',
    lat: -21.3411,
    lon: -47.7261,
    valorCobrar: 12.0,
    obs: null,
    status: 'coletado',
    rotaId: ROTA_DEMO_ID,
    entregadorId: ENTREGADORES_IDS.juliana,
    createdAt: hoje(10, 40),
  },
  {
    id: 'a1b2c3d4-0007-4007-8007-000000000007',
    empresaId: EMPRESA_ID,
    clienteNome: 'Maria Aparecida',
    clienteTelefone: '(16) 99789-0123',
    enderecoTexto: 'Rua Duque de Caxias, 301 - Jardim das Palmeiras',
    lat: null,
    lon: null,
    valorCobrar: 89.9,
    obs: 'Bolo de aniversário — frágil',
    status: 'criado',
    rotaId: null,
    entregadorId: null,
    createdAt: hoje(11, 2),
  },
  {
    id: 'a1b2c3d4-0008-4008-8008-000000000008',
    empresaId: EMPRESA_ID,
    clienteNome: 'Nelson Prado',
    clienteTelefone: '(16) 99890-1234',
    enderecoTexto: 'Av. Presidente Kennedy, 890 - Jardim Primavera',
    lat: -21.3372,
    lon: -47.7247,
    valorCobrar: 55.0,
    obs: 'Cliente ausente — reagendar p/ amanhã',
    status: 'falhou',
    rotaId: ROTA_DEMO_ID,
    entregadorId: ENTREGADORES_IDS.juliana,
    createdAt: ontem(16, 40),
  },
];

/** Rota de demonstração: saída da padaria + 6 paradas no centro de Cravinhos.
 *  Coordenadas plausíveis em torno de [-21.342, -47.731]. */
export const mockRotas: RotaDemo[] = [
  {
    id: ROTA_DEMO_ID,
    empresaId: EMPRESA_ID,
    entregadorId: ENTREGADORES_IDS.juliana,
    entregadorNome: 'Juliana Ferreira',
    status: 'em_andamento',
    partidaNome: 'Padaria Pão Quente',
    partidaLat: -21.3396,
    partidaLon: -47.7268,
    coordenadas: [
      [-47.7268, -21.3396], // saída: Padaria Pão Quente
      [-47.7281, -21.3401],
      [-47.7295, -21.3405], // parada 1
      [-47.7316, -21.3396],
      [-47.7332, -21.3388], // parada 2
      [-47.7347, -21.3407],
      [-47.735, -21.3431], // parada 3
      [-47.7338, -21.3445],
      [-47.7322, -21.3452], // parada 4
      [-47.7298, -21.3453],
      [-47.7279, -21.3447], // parada 5
      [-47.7266, -21.3428],
      [-47.7261, -21.3411], // parada 6
    ],
    paradas: [
      {
        ordem: 1,
        pedidoId: 'a1b2c3d4-0001-4001-8001-000000000001',
        clienteNome: 'Dona Marta',
        enderecoTexto: 'Rua Sete de Setembro, 120 - Centro',
        status: 'entregue',
        lat: -21.3405,
        lon: -47.7295,
      },
      {
        ordem: 2,
        pedidoId: 'a1b2c3d4-0002-4002-8002-000000000002',
        clienteNome: 'Antônio Ribeiro',
        enderecoTexto: 'Rua Barão do Rio Branco, 45 - Centro',
        status: 'entregue',
        lat: -21.3388,
        lon: -47.7332,
      },
      {
        ordem: 3,
        pedidoId: 'a1b2c3d4-0003-4003-8003-000000000003',
        clienteNome: 'Cida Rocha',
        enderecoTexto: 'Rua Prudente de Moraes, 210 - Centro',
        status: 'entregue',
        lat: -21.3431,
        lon: -47.735,
      },
      {
        ordem: 4,
        pedidoId: 'a1b2c3d4-0004-4004-8004-000000000004',
        clienteNome: 'João Baptista',
        enderecoTexto: 'Rua Nove de Julho, 33 - Vila Xavier',
        status: 'a_caminho',
        lat: -21.3452,
        lon: -47.7322,
      },
      {
        ordem: 5,
        pedidoId: 'a1b2c3d4-0005-4005-8005-000000000005',
        clienteNome: 'Terezinha Souza',
        enderecoTexto: 'Rua Rui Barbosa, 512 - Jardim América',
        status: 'a_caminho',
        lat: -21.3447,
        lon: -47.7279,
      },
      {
        ordem: 6,
        pedidoId: 'a1b2c3d4-0006-4006-8006-000000000006',
        clienteNome: 'Carlos Eduardo',
        enderecoTexto: 'Rua XV de Novembro, 78 - Centro',
        status: 'coletado',
        lat: -21.3411,
        lon: -47.7261,
      },
    ],
  },
];
