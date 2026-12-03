import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { captureApi } from '../api/capture';
import { useSession } from '../api/auth';
import { DEMO_COMPANY_ID } from '../api/client';
import type { CompanyMode, PlanType } from '../api/types';

/**
 * Account mode (store × driver) and plan — drive dashboard LAYOUT (nav, home)
 * without changing APIs. Company enters queryKey so cache doesn't leak
 * between accounts, like in queries.ts hooks.
 */

/** GET /companies/:companyId/mode-plan. Without session (demo) query is
 *  disabled — undefined `data` makes layout assume 'store', without fake request.
 *  LOGGED IN queries always, including in demo account. */
export function useModePlan() {
  const session = useSession();
  const companyId = session.company?.id ?? DEMO_COMPANY_ID;
  return useQuery({
    queryKey: ['mode-plan', companyId],
    queryFn: captureApi.modePlan.get,
    enabled: session.loggedIn,
    staleTime: 60_000,
    retry: false,
  });
}

/** POST /companies/:companyId/mode — invalidates mode-plan so layout changes
 *  (nav + home) instantly. */
export function useSetMode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mode: CompanyMode) => captureApi.modePlan.setMode(mode),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mode-plan'] });
    },
  });
}

/** POST /companies/:companyId/plan — activates daily/weekly/monthly (pilot:
 *  only marks validity) and refreshes plan card. */
export function useActivatePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (type: PlanType) => captureApi.modePlan.activatePlan(type),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mode-plan'] });
    },
  });
}

/** Driver layout? ('driver' mode on account — lean nav and "My day" home
 *  instead of store dashboard). Default false: demo, loading query or
 *  offline = store layout, which is what always existed. */
export function useDriverLayout(): boolean {
  return useModePlan().data?.mode === 'driver';
}
