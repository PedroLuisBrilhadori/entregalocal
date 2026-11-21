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
