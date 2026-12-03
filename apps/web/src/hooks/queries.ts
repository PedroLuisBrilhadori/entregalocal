import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, DEMO_COMPANY_ID, DEMO_ORIGIN } from '../api/client';
import { useSession } from '../api/auth';
import { mockCouriers, mockOrders, mockRoutes } from '../api/mock';
import type { CreateCourierDto, CreateOrderDto, PlanBatchResult } from '../api/types';

/**
 * Reading hooks: mock `placeholderData` for instant render and explicit
 * fallback (`data ?? mock`) when API fails/offline — UI never breaks without
 * backend. `retry: false` to fall back to mock fast (pilot runs long without
 * API).
 *
 * Mock only applies to DEMO MODE (demo company, no login): logged in with
 * real account, fake data on screen would be misleading — offline becomes
 * empty list + notice. Session company enters queryKey so cache doesn't
 * leak between accounts (login/logout changes key and refetches queries).
 */

/** Active company via reactive session hook — re-renders data hooks when
 *  session changes (login/logout), updating queryKey and calls together. */
function useCompanyId(): string {
  return useSession().company?.id ?? DEMO_COMPANY_ID;
}

export function useOrders() {
  const companyId = useCompanyId();
  const demo = companyId === DEMO_COMPANY_ID;
  const query = useQuery({
    queryKey: ['orders', companyId],
    queryFn: api.orders.list,
    placeholderData: demo ? mockOrders : undefined,
    retry: false,
  });
  return {
    ...query,
    orders: query.data ?? (demo ? mockOrders : []),
    offline: query.isError,
  };
}

export function useCouriers() {
  const companyId = useCompanyId();
  const demo = companyId === DEMO_COMPANY_ID;
  const query = useQuery({
    queryKey: ['couriers', companyId],
    queryFn: api.couriers.list,
    placeholderData: demo ? mockCouriers : undefined,
    retry: false,
  });
  return {
    ...query,
    couriers: query.data ?? (demo ? mockCouriers : []),
    offline: query.isError,
  };
}

/** Routes for a day (YYYY-MM-DD). Mock fallback is filtered by date — offline,
 *  days other than today are empty (mock only exists for "today"). */
export function useRoutes(date: string) {
  const companyId = useCompanyId();
  const demo = companyId === DEMO_COMPANY_ID;
  const fallback = demo ? mockRoutes.filter((r) => r.date === date) : [];
  const query = useQuery({
    queryKey: ['routes', companyId, date],
    queryFn: () => api.routes.list(date),
    placeholderData: demo ? fallback : undefined,
    retry: false,
  });
  return {
    ...query,
    routes: query.data ?? fallback,
    offline: query.isError,
  };
}

/** Plans 1 route (`plan`) or a batch (`planBatch`, 2+ couriers) and
 *  normalizes result to `PlanBatchResult`. */
export function usePlanRoutes() {
  const queryClient = useQueryClient();
  const companyId = useCompanyId();
  return useMutation({
    mutationFn: async ({
      courierIds,
      orderIds,
    }: {
      courierIds: string[];
      orderIds: string[];
    }): Promise<PlanBatchResult> => {
      if (courierIds.length === 1) {
        const r = await api.routes.plan({
          companyId,
          courierId: courierIds[0],
          orderIds,
          originLat: DEMO_ORIGIN.lat,
          originLon: DEMO_ORIGIN.lon,
        });
        return {
          routes: [
            {
              courierId: courierIds[0],
              routeId: r.routeId,
              sequence: r.sequence,
              durationMin: r.durationMin,
            },
          ],
          ignored: 0,
          strategy: r.strategy,
        };
      }
      return api.routes.planBatch({
        companyId,
        courierIds,
        orderIds,
        originLat: DEMO_ORIGIN.lat,
        originLon: DEMO_ORIGIN.lon,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['routes'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

/** Deletes route (DELETE /routes/:id — stop orders go back to 'created')
 *  and refreshes routes + orders: released ones reappear in planning modal,
 *  which already filters 'created' status. */
export function useDeleteRoute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.routes.delete(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['routes'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateOrderDto) => api.orders.create(dto),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useCreateCourier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateCourierDto) => api.couriers.create(dto),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['couriers'] });
    },
  });
}

/** Public tracking (end customer link): 10s polling with previous
 *  placeholderData — refetch doesn't blink page. No mock fallback:
 *  orderId is real (came from link), mock doesn't make sense here. */
export function useTrackOrder(orderId: string) {
  return useQuery({
    queryKey: ['public', 'track', orderId],
    queryFn: () => api.public.track(orderId),
    enabled: orderId !== '',
    refetchInterval: 10_000,
    placeholderData: (previous) => previous,
    retry: false,
  });
}
