import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, EMPRESA_DEMO_ID, ORIGEM_DEMO } from '../api/client';
import { useSessao } from '../api/auth';
import { mockEntregadores, mockPedidos, mockRotas } from '../api/mock';
import type { CriarEntregadorDto, CriarPedidoDto, PlanejarLoteResultado } from '../api/types';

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
function useEmpresaId(): string {
  return useSessao().empresa?.id ?? EMPRESA_DEMO_ID;
}

export function usePedidos() {
  const empresaId = useEmpresaId();
  const demo = empresaId === EMPRESA_DEMO_ID;
  const query = useQuery({
    queryKey: ['pedidos', empresaId],
    queryFn: api.pedidos.list,
    placeholderData: demo ? mockPedidos : undefined,
    retry: false,
  });
  return {
    ...query,
    pedidos: query.data ?? (demo ? mockPedidos : []),
    offline: query.isError,
  };
}

export function useEntregadores() {
  const empresaId = useEmpresaId();
  const demo = empresaId === EMPRESA_DEMO_ID;
  const query = useQuery({
    queryKey: ['entregadores', empresaId],
    queryFn: api.entregadores.list,
    placeholderData: demo ? mockEntregadores : undefined,
    retry: false,
  });
  return {
    ...query,
    entregadores: query.data ?? (demo ? mockEntregadores : []),
    offline: query.isError,
  };
}

/** Routes for a day (YYYY-MM-DD). Mock fallback is filtered by date — offline,
 *  days other than today are empty (mock only exists for "today"). */
export function useRotas(data: string) {
  const empresaId = useEmpresaId();
  const demo = empresaId === EMPRESA_DEMO_ID;
  const fallback = demo ? mockRotas.filter((r) => r.data === data) : [];
  const query = useQuery({
    queryKey: ['rotas', empresaId, data],
    queryFn: () => api.rotas.list(data),
    placeholderData: demo ? fallback : undefined,
    retry: false,
  });
  return {
    ...query,
    rotas: query.data ?? fallback,
    offline: query.isError,
  };
}

/** Plans 1 route (`planejar`) or a batch (`planejarLote`, 2+ drivers) and
 *  normalizes result to `PlanejarLoteResultado`. */
export function usePlanejarRotas() {
  const queryClient = useQueryClient();
  const empresaId = useEmpresaId();
  return useMutation({
    mutationFn: async ({
      entregadorIds,
      pedidoIds,
    }: {
      entregadorIds: string[];
      pedidoIds: string[];
    }): Promise<PlanejarLoteResultado> => {
      if (entregadorIds.length === 1) {
        const r = await api.rotas.planejar({
          empresaId,
          entregadorId: entregadorIds[0],
          pedidoIds,
          origemLat: ORIGEM_DEMO.lat,
          origemLon: ORIGEM_DEMO.lon,
        });
        return {
          rotas: [{ entregadorId: entregadorIds[0], rotaId: r.rotaId, ordem: r.ordem, duracaoMin: r.duracaoMin }],
          ignorados: [],
        };
      }
      return api.rotas.planejarLote({
        empresaId,
        entregadorIds,
        pedidoIds,
        origemLat: ORIGEM_DEMO.lat,
        origemLon: ORIGEM_DEMO.lon,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rotas'] });
      void queryClient.invalidateQueries({ queryKey: ['pedidos'] });
    },
  });
}

/** Deletes route (DELETE /rotas/:id — stop orders go back to 'criado')
 *  and refreshes routes + orders: released ones reappear in planning modal,
 *  which already filters 'criado' status. */
export function useExcluirRota() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.rotas.excluir(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['rotas'] });
      void queryClient.invalidateQueries({ queryKey: ['pedidos'] });
    },
  });
}

export function useCriarPedido() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: CriarPedidoDto) => api.pedidos.create(dto),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['pedidos'] });
    },
  });
}

export function useCriarEntregador() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: CriarEntregadorDto) => api.entregadores.create(dto),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['entregadores'] });
    },
  });
}

/** Public tracking (end customer link): 10s polling with previous
 *  placeholderData — refetch doesn't blink page. No mock fallback:
 *  pedidoId is real (came from link), mock doesn't make sense here. */
export function useAcompanharPedido(pedidoId: string) {
  return useQuery({
    queryKey: ['publico', 'acompanhar', pedidoId],
    queryFn: () => api.publico.acompanhar(pedidoId),
    enabled: pedidoId !== '',
    refetchInterval: 10_000,
    placeholderData: (anterior) => anterior,
    retry: false,
  });
}
