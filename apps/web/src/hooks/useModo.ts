import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { capturaApi } from '../api/captura';
import { useSessao } from '../api/auth';
import { EMPRESA_DEMO_ID } from '../api/client';
import type { ModoEmpresa, PlanoTipo } from '../api/types';

/**
 * Account mode (store × driver) and plan — drive dashboard LAYOUT (nav, home)
 * without changing APIs. Company enters queryKey so cache doesn't leak
 * between accounts, like in queries.ts hooks.
 */

/** GET /empresas/:empresaId/modo-plano. Without session (demo) query is
 *  disabled — undefined `data` makes layout assume 'store', without fake request.
 *  LOGGED IN queries always, including in demo account. */
export function useModoPlano() {
  const sessao = useSessao();
  const empresaId = sessao.empresa?.id ?? EMPRESA_DEMO_ID;
  return useQuery({
    queryKey: ['modo-plano', empresaId],
    queryFn: capturaApi.modoPlano.ver,
    enabled: sessao.logado,
    staleTime: 60_000,
    retry: false,
  });
}

/** POST /empresas/:empresaId/modo — invalidates modo-plano so layout changes
 *  (nav + home) instantly. */
export function useDefinirModo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (modo: ModoEmpresa) => capturaApi.modoPlano.definirModo(modo),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['modo-plano'] });
    },
  });
}

/** POST /empresas/:empresaId/plano — activates daily/weekly/monthly (pilot:
 *  only marks validity) and refreshes plan card. */
export function useAtivarPlano() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tipo: PlanoTipo) => capturaApi.modoPlano.ativarPlano(tipo),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['modo-plano'] });
    },
  });
}

/** Driver layout? ('motorista' mode on account — lean nav and "My day" home
 *  instead of store dashboard). Default false: demo, loading query or
 *  offline = store layout, which is what always existed. */
export function useLayoutMotorista(): boolean {
  return useModoPlano().data?.modo === 'motorista';
}
