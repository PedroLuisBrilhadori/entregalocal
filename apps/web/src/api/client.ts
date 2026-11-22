import { empresaAtiva, tokenAtual } from './auth';
import type {
  AcompanharPedido,
  CriarEntregadorDto,
  CriarPedidoDto,
  Entregador,
  ExcluirRotaResultado,
  GeocodingResultado,
  Pedido,
  PlanejarLoteDto,
  PlanejarLoteResultado,
  PlanejarRotaDto,
  PlanejarRotaResultado,
  RotaApi,
} from './types';

/** Empresa do piloto Cravinhos/SP — fallback quando não há sessão logada
 *  (modo demonstração). */
export const EMPRESA_DEMO_ID = '00000000-0000-4000-8000-000000000001';

/** Origem fixa das rotas da empresa demo (centro de Cravinhos/SP).
 *  Fase 2: passa a vir do cadastro da empresa. */
export const ORIGEM_DEMO = { lat: -21.3403, lon: -47.7292 };

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** id da empresa ativa: da sessão logada, ou a demo quando deslogado.
 *  Consultado NA HORA da chamada (a sessão pode mudar a qualquer momento na
 *  vida da aba) — por isso os métodos do `api` chamam esta função, não uma
 *  constante avaliada em carga de módulo. (Exportada p/ o client de captura
 *  reusar a mesma resolução de tenant.) */
export function empresaIdAtual(): string {
  return empresaAtiva() ?? EMPRESA_DEMO_ID;
}

/** Wrapper de fetch compartilhado (client de captura reusa o mesmo). */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const token = tokenAtual(); // Authorization é opcional na API — só envia logado
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    // fetch só rejeita em erro de rede (API offline, CORS...) — normalizamos
    // para o react-query cair no fallback mock sem stack trace no console.
    throw new Error(`API indisponível (${API_URL}) — verifique se apps/api está no ar`);
  }

  if (!res.ok) {
    let detalhe = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { message?: unknown };
      if (typeof body.message === 'string') detalhe = body.message;
    } catch {
      // corpo não-JSON — mantém o status como detalhe
    }
    throw new Error(`Erro ${res.status} em ${path}: ${detalhe}`);
  }

  return (await res.json()) as T;
}

export const api = {
  pedidos: {
    /** GET /empresas/:empresaId/pedidos */
    list: () => request<Pedido[]>(`/empresas/${empresaIdAtual()}/pedidos`),
    /** POST /empresas/:empresaId/pedidos */
    create: (dto: CriarPedidoDto) =>
      request<Pedido>(`/empresas/${empresaIdAtual()}/pedidos`, {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
  },
  entregadores: {
    /** GET /empresas/:empresaId/entregadores */
    list: () => request<Entregador[]>(`/empresas/${empresaIdAtual()}/entregadores`),
    /** POST /empresas/:empresaId/entregadores */
    create: (dto: CriarEntregadorDto) =>
      request<Entregador>(`/empresas/${empresaIdAtual()}/entregadores`, {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
  },
  rotas: {
    /** GET /empresas/:empresaId/rotas?data=YYYY-MM-DD (sem data = todas) */
    list: (data?: string) =>
      request<RotaApi[]>(
        `/empresas/${empresaIdAtual()}/rotas${data ? `?data=${data}` : ''}`,
      ),
    /** POST /rotas/planejar — sequencia os pedidos de UM entregador */
    planejar: (dto: PlanejarRotaDto) =>
      request<PlanejarRotaResultado>('/rotas/planejar', {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
    /** POST /rotas/planejar-lote — distribui pedidos entre vários entregadores */
    planejarLote: (dto: PlanejarLoteDto) =>
      request<PlanejarLoteResultado>('/rotas/planejar-lote', {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
    /** DELETE /rotas/:id — exclui a rota; pedidos das paradas voltam p/ 'criado' */
    excluir: (id: string) =>
      request<ExcluirRotaResultado>(`/rotas/${id}`, { method: 'DELETE' }),
  },
  geocoding: {
    /** GET /geocoding/buscar?q= — proxy Nominatim com cache de 30 dias na API */
    buscar: (q: string) =>
      request<GeocodingResultado[]>(`/geocoding/buscar?q=${encodeURIComponent(q)}`),
  },
  publico: {
    /** GET /publico/pedidos/:pedidoId/acompanhar — link do cliente final,
     *  sem auth (o UUID do pedido é o segredo). */
    acompanhar: (pedidoId: string) =>
      request<AcompanharPedido>(`/publico/pedidos/${pedidoId}/acompanhar`),
  },
};
