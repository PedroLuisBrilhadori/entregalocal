/**
 * NestJS API contract (apps/api/src/modules/<mod>/dtos).
 * This file mirrors EXACTLY the agreed DTOs — do not invent fields here;
 * if the API changes, change here and in the DTOs together.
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
  /** filled by autocomplete — order is georeferenced from birth */
  lat?: number;
  lon?: number;
  valorCobrar?: number;
  obs?: string;
}

/** GET /geocoding/buscar — Nominatim proxy (30d cache on API) */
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
// Routes (GET /empresas/:empresaId/rotas, POST /rotas/planejar[-lote])
// ---------------------------------------------------------------------------

export type RotaStatus = 'planejada' | 'em_andamento' | 'concluida';

/** Route stop — GET /empresas/:empresaId/rotas?data=YYYY-MM-DD */
export interface RotaParadaApi {
  ordem: number;
  pedidoId: string;
  clienteNome: string;
  enderecoTexto: string;
  lat: number;
  lon: number;
  status: PedidoStatus;
  /** estimated time to stop (min), counted from origin */
  etaMin: number;
}

/** GET /empresas/:empresaId/rotas?data=YYYY-MM-DD */
export interface RotaApi {
  id: string;
  /** route day (YYYY-MM-DD) */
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

/** POST /rotas/planejar — result */
export interface PlanejarRotaResultado {
  rotaId: string;
  /** ordered sequence of pedidoIds after optimization */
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

/** A route assigned to a driver within a planned batch. */
export interface RotaLotePlanejada {
  entregadorId: string;
  rotaId: string;
  /** ordered sequence of pedidoIds after optimization */
  ordem: string[];
  duracaoMin: number;
}

/** POST /rotas/planejar-lote — result */
export interface PlanejarLoteResultado {
  rotas: RotaLotePlanejada[];
  /** pedidoIds that didn't enter any route (e.g. without coordinate) */
  ignorados: string[];
}

/** DELETE /rotas/:id — result */
export interface ExcluirRotaResultado {
  id: string;
  excluida: boolean;
  /** how many stop orders went back to 'criado' */
  pedidosRevertidos: number;
}

// ---------------------------------------------------------------------------
// Photo capture + mode/plan (apps/api/src/modules/captura) — same API
// for store and marketplace driver, distinct web layouts.
// ---------------------------------------------------------------------------

/** account mode: 'loja' = merchant with delivery riders; 'motorista' = delivers
 *  for marketplaces and uses tool for self (captures batch by photo). */
export type ModoEmpresa = 'loja' | 'motorista';

export type PlanoTipo = 'teste' | 'diario' | 'semanal' | 'mensal';

/** GET /empresas/:empresaId/modo-plano */
export interface ModoPlano {
  modo: ModoEmpresa;
  planoTipo: PlanoTipo;
  planoValidoAte: string | null;
  planoAtivo: boolean;
}

/** GET /captura/status — server OCR health */
export interface CapturaStatus {
  ocr: boolean;
}

/** delivery extracted from photo (POST /captura/foto) — lat null = whoever
 *  confirms needs to edit address and search coordinate on map. */
export interface RascunhoCaptura {
  nome: string | null;
  endereco: string;
  /** OCR text snippet where draft came from (proof for verification) */
  bruto: string;
  lat: number | null;
  lon: number | null;
}

/** POST /captura/foto — result */
export interface CapturaFotoResultado {
  textoOcr: string;
  rascunhos: RascunhoCaptura[];
}

/** POST /captura/confirmar — draft already edited in UI */
export interface RascunhoConfirmarDto {
  nome?: string | null;
  endereco: string;
  telefone?: string | null;
  lat?: number | null;
  lon?: number | null;
  valorCobrar?: number | null;
}

/** POST /captura/confirmar — body */
export interface CapturaConfirmarDto {
  empresaId: string;
  rascunhos: RascunhoConfirmarDto[];
  /** plan route on confirmation (1 click from batch to route) */
  planejar?: boolean;
  entregadorId?: string;
  estrategia?: 'heuristica' | 'otima';
}

/** route created along with orders (planejar: true) */
export interface RotaCaptura {
  rotaId: string;
  /** ordered sequence of pedidoIds after optimization */
  ordem: string[];
  duracaoMin: number;
}

/** POST /captura/confirmar — result */
export interface CapturaConfirmarResultado {
  pedidosCriados: string[];
  rota?: RotaCaptura;
  /** drafts that didn't become orders (e.g. without coordinate) */
  ignorados: number;
}

// ---------------------------------------------------------------------------
// Public tracking (GET /publico/pedidos/:pedidoId/acompanhar) — link sent by
// commerce via WhatsApp; without login, order UUID is the secret.
// ---------------------------------------------------------------------------

/** Rider position — only comes with status='a_caminho' + consent +
 *  last point <5 min (LGPD). Otherwise API returns null. */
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
  /** from today's route stop; null if order is not on route */
  etaMin: number | null;
}
