/**
 * Contrato da API NestJS (apps/api/src/modules/<mod>/dtos).
 * Este arquivo espelha EXATAMENTE os DTOs acordados — não inventar campos aqui;
 * se a API mudar, mude aqui e nos DTOs juntos.
 */

export type PedidoStatus =
  | 'criado'
  | 'atribuido'
  | 'coletado'
  | 'a_caminho'
  | 'entregue'
  | 'falhou';

export type EntregadorVeiculo = 'moto' | 'bicicleta' | 'carro';

export type EntregadorStatus = 'offline' | 'disponivel' | 'em_rota';

export interface Pedido {
  id: string;
  empresaId: string;
  clienteNome: string;
  clienteTelefone: string;
  enderecoTexto: string;
  lat: number | null;
  lon: number | null;
  valorCobrar: number | null;
  obs: string | null;
  status: PedidoStatus;
  rotaId: string | null;
  entregadorId: string | null;
  createdAt: string;
}

export interface CriarPedidoDto {
  clienteNome: string;
  clienteTelefone: string;
  enderecoTexto: string;
  /** preenchidos pelo autocomplete — pedido já nasce georreferenciado */
  lat?: number;
  lon?: number;
  valorCobrar?: number;
  obs?: string;
}

/** GET /geocoding/buscar — proxy Nominatim (cache 30d na API) */
export interface GeocodingResultado {
  label: string;
  lat: number;
  lon: number;
  tipo: string;
}

export interface Entregador {
  id: string;
  nome: string;
  telefone: string;
  veiculo: EntregadorVeiculo;
  status: EntregadorStatus;
  consentimentoLocalizacao: boolean;
}

/** POST /empresas/:empresaId/entregadores — body */
export interface CriarEntregadorDto {
  nome: string;
  telefone: string;
  veiculo: EntregadorVeiculo;
}

// ---------------------------------------------------------------------------
// Rotas (GET /empresas/:empresaId/rotas, POST /rotas/planejar[-lote])
// ---------------------------------------------------------------------------

export type RotaStatus = 'planejada' | 'em_andamento' | 'concluida';

/** Parada de uma rota — GET /empresas/:empresaId/rotas?data=YYYY-MM-DD */
export interface RotaParadaApi {
  ordem: number;
  pedidoId: string;
  clienteNome: string;
  enderecoTexto: string;
  lat: number;
  lon: number;
  status: PedidoStatus;
  /** tempo estimado até a parada (min), contado da origem */
  etaMin: number;
}

/** GET /empresas/:empresaId/rotas?data=YYYY-MM-DD */
export interface RotaApi {
  id: string;
  /** dia da rota (YYYY-MM-DD) */
  data: string;
  status: RotaStatus;
  entregadorId: string;
  entregadorNome: string;
  paradas: RotaParadaApi[];
  duracaoEstimadaMin: number;
}

/** POST /rotas/planejar — body */
export interface PlanejarRotaDto {
  empresaId: string;
  entregadorId: string;
  pedidoIds: string[];
  origemLat: number;
  origemLon: number;
}

/** POST /rotas/planejar — resultado */
export interface PlanejarRotaResultado {
  rotaId: string;
  /** sequência ordenada de pedidoIds após a otimização */
  ordem: string[];
  duracaoMin: number;
}

/** POST /rotas/planejar-lote — body */
export interface PlanejarLoteDto {
  empresaId: string;
  entregadorIds: string[];
  pedidoIds: string[];
  origemLat: number;
  origemLon: number;
}

/** Uma rota atribuída a um entregador dentro de um lote planejado. */
export interface RotaLotePlanejada {
  entregadorId: string;
  rotaId: string;
  /** sequência ordenada de pedidoIds após a otimização */
  ordem: string[];
  duracaoMin: number;
}

/** POST /rotas/planejar-lote — resultado */
export interface PlanejarLoteResultado {
  rotas: RotaLotePlanejada[];
  /** pedidoIds que não entraram em nenhuma rota (ex.: sem coordenada) */
  ignorados: string[];
}

/** DELETE /rotas/:id — resultado */
export interface ExcluirRotaResultado {
  id: string;
  excluida: boolean;
  /** quantos pedidos das paradas voltaram para 'criado' */
  pedidosRevertidos: number;
}

// ---------------------------------------------------------------------------
// Acompanhamento público (GET /publico/pedidos/:pedidoId/acompanhar) — link
// que o comércio envia por WhatsApp; sem login, o UUID do pedido é o segredo.
// ---------------------------------------------------------------------------

/** Posição do motoboy — só vem com status='a_caminho' + consentimento +
 *  último ponto <5 min (LGPD). Fora disso a API devolve null. */
export interface PosicaoMotoboy {
  lat: number;
  lon: number;
  em: string;
}

export interface AcompanharPedido {
  pedidoId: string;
  clientePrimeiroNome: string;
  status: PedidoStatus;
  atualizadoEm: string;
  rotaStatus: RotaStatus | null;
  posicaoMotoboy: PosicaoMotoboy | null;
  /** da parada da rota de hoje; null se o pedido não estiver em rota */
  etaMin: number | null;
}
