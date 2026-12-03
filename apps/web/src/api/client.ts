import { activeCompany, currentToken } from './auth';
import type {
  Courier,
  CreateCourierDto,
  CreateOrderDto,
  DeleteRouteResult,
  GeocodingResult,
  Order,
  PlanBatchDto,
  PlanBatchResult,
  PlanRouteDto,
  PlanRouteResult,
  Route,
  TrackOrder,
} from './types';

/** Cravinhos/SP pilot company — fallback when there is no logged-in session
 *  (demo mode). */
export const DEMO_COMPANY_ID = '00000000-0000-4000-8000-000000000001';

/** Fixed origin for demo company routes (Cravinhos/SP center).
 *  Phase 2: will come from company registration. */
export const DEMO_ORIGIN = { lat: -21.3403, lon: -47.7292 };

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Active company ID: from logged-in session, or demo when logged out.
 *  Queried AT CALL TIME (session can change at any time during tab lifetime)
 *  — that's why `api` methods call this function, not a constant evaluated
 *  at module load. (Exported for capture client to reuse the same tenant
 *  resolution). */
export function currentCompanyId(): string {
  return activeCompany() ?? DEMO_COMPANY_ID;
}

/** Shared fetch wrapper (capture client reuses the same). */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const token = currentToken(); // Authorization is optional on API — only send when logged in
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
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { message?: unknown };
      if (typeof body.message === 'string') detail = body.message;
    } catch {
      // Non-JSON body — keep status as detail
    }
    throw new Error(`Error ${res.status} at ${path}: ${detail}`);
  }

  return (await res.json()) as T;
}

export const api = {
  orders: {
    /** GET /companies/:companyId/orders */
    list: () => request<Order[]>(`/companies/${currentCompanyId()}/orders`),
    /** POST /companies/:companyId/orders */
    create: (dto: CreateOrderDto) =>
      request<Order>(`/companies/${currentCompanyId()}/orders`, {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
  },
  couriers: {
    /** GET /companies/:companyId/couriers */
    list: () => request<Courier[]>(`/companies/${currentCompanyId()}/couriers`),
    /** POST /companies/:companyId/couriers */
    create: (dto: CreateCourierDto) =>
      request<Courier>(`/companies/${currentCompanyId()}/couriers`, {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
  },
  routes: {
    /** GET /companies/:companyId/routes?date=YYYY-MM-DD (no date = all) */
    list: (date?: string) =>
      request<Route[]>(
        `/companies/${currentCompanyId()}/routes${date ? `?date=${date}` : ''}`,
      ),
    /** POST /routes/plan — sequences orders for ONE courier */
    plan: (dto: PlanRouteDto) =>
      request<PlanRouteResult>('/routes/plan', {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
    /** POST /routes/plan-batch — distributes orders among multiple couriers */
    planBatch: (dto: PlanBatchDto) =>
      request<PlanBatchResult>('/routes/plan-batch', {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
    /** DELETE /routes/:id — deletes route; stop orders go back to 'created' */
    delete: (id: string) =>
      request<DeleteRouteResult>(`/routes/${id}`, { method: 'DELETE' }),
  },
  geocoding: {
    /** GET /geocoding/search?q= — Nominatim proxy with 30-day cache on API */
    search: (q: string) =>
      request<GeocodingResult[]>(`/geocoding/search?q=${encodeURIComponent(q)}`),
  },
  public: {
    /** GET /public/orders/:orderId/track — end customer link,
     *  without auth (order UUID is the secret). */
    track: (orderId: string) =>
      request<TrackOrder>(`/public/orders/${orderId}/track`),
  },
};
