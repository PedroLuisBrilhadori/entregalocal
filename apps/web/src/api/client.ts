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

/** Cravinhos/SP pilot company — fallback when there is no logged-in session
 *  (demo mode). */
export const EMPRESA_DEMO_ID = '00000000-0000-4000-8000-000000000001';

/** Fixed origin for demo company routes (Cravinhos/SP center).
 *  Phase 2: will come from company registration. */
export const ORIGEM_DEMO = { lat: -21.3403, lon: -47.7292 };

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Active company ID: from logged-in session, or demo when logged out.
 *  Queried AT CALL TIME (session can change at any time during tab lifetime)
 *  — that's why `api` methods call this function, not a constant evaluated
 *  at module load. (Exported for capture client to reuse the same tenant
 *  resolution). */
export function empresaIdAtual(): string {
  return empresaAtiva() ?? EMPRESA_DEMO_ID;
}

/** Shared fetch wrapper (capture client reuses the same). */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const token = tokenAtual(); // Authorization is optional on API — only send when logged in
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
    // fetch only rejects on network error (offline API, CORS...) — normalized
    // so react-query falls back to mock without console stack trace.
    throw new Error(`API unavailable (${API_URL}) — check if apps/api is running`);
  }

  if (!res.ok) {
    let detalhe = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { message?: unknown };
      if (typeof body.message === 'string') detalhe = body.message;
    } catch {
      // Non-JSON body — keep status as detail
    }
    throw new Error(`Error ${res.status} at ${path}: ${detalhe}`);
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
    /** GET /empresas/:empresaId/rotas?data=YYYY-MM-DD (no date = all) */
    list: (data?: string) =>
      request<RotaApi[]>(
        `/empresas/${empresaIdAtual()}/rotas${data ? `?data=${data}` : ''}`,
      ),
    /** POST /rotas/planejar — sequences orders for ONE driver */
    planejar: (dto: PlanejarRotaDto) =>
      request<PlanejarRotaResultado>('/rotas/planejar', {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
    /** POST /rotas/planejar-lote — distributes orders among multiple drivers */
    planejarLote: (dto: PlanejarLoteDto) =>
      request<PlanejarLoteResultado>('/rotas/planejar-lote', {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
    /** DELETE /rotas/:id — deletes route; stop orders go back to 'criado' */
    excluir: (id: string) =>
      request<ExcluirRotaResultado>(`/rotas/${id}`, { method: 'DELETE' }),
  },
  geocoding: {
    /** GET /geocoding/buscar?q= — Nominatim proxy with 30-day cache on API */
    buscar: (q: string) =>
      request<GeocodingResultado[]>(`/geocoding/buscar?q=${encodeURIComponent(q)}`),
  },
  publico: {
    /** GET /publico/pedidos/:pedidoId/acompanhar — end customer link,
     *  without auth (order UUID is the secret). */
    acompanhar: (pedidoId: string) =>
      request<AcompanharPedido>(`/publico/pedidos/${pedidoId}/acompanhar`),
  },
};
