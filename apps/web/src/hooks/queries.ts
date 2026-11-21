import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, EMPRESA_DEMO_ID, ORIGEM_DEMO } from '../api/client';
import { mockEntregadores, mockPedidos, mockRotas } from '../api/mock';
import type { CriarEntregadorDto, CriarPedidoDto, PlanejarLoteResultado } from '../api/types';

/**
 * Hooks de leitura: `placeholderData` do mock para render instantânea e
 * fallback explícito (`data ?? mock`) quando a API falha/offline — a UI nunca
 * quebra sem backend. `retry: false` para cair no mock rápido (piloto roda
 * muito tempo sem API no ar).
 */

export function usePedidos() {
  const query = useQuery({
    queryKey: ['pedidos', 'empresa-demo'],
    queryFn: api.pedidos.list,
    placeholderData: mockPedidos,
    retry: false,
  });
  return {
    ...query,
    pedidos: query.data ?? mockPedidos,
    offline: query.isError,
  };
}

export function useEntregadores() {
  const query = useQuery({
    queryKey: ['entregadores', 'empresa-demo'],
    queryFn: api.entregadores.list,
    placeholderData: mockEntregadores,
    retry: false,
  });
  return {
    ...query,
    entregadores: query.data ?? mockEntregadores,
    offline: query.isError,
  };
}

/** Rotas de um dia (YYYY-MM-DD). Fallback mock é filtrado pela data — offline,
 *  dias diferentes de hoje ficam vazios (o mock só existe para "hoje"). */
export function useRotas(data: string) {
  const query = useQuery({
    queryKey: ['rotas', 'empresa-demo', data],
    queryFn: () => api.rotas.list(data),
    placeholderData: mockRotas.filter((r) => r.data === data),
    retry: false,
  });
  return {
    ...query,
    rotas: query.data ?? mockRotas.filter((r) => r.data === data),
    offline: query.isError,
  };
}

/** Planeja 1 rota (`planejar`) ou um lote (`planejarLote`, 2+ entregadores) e
 *  normaliza o resultado para `PlanejarLoteResultado`. */
export function usePlanejarRotas() {
  const queryClient = useQueryClient();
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
          empresaId: EMPRESA_DEMO_ID,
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
        empresaId: EMPRESA_DEMO_ID,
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

/** Exclui a rota (DELETE /rotas/:id — pedidos das paradas voltam p/ 'criado')
 *  e refresca rotas + pedidos: os liberados reaparecem no modal de
 *  planejamento, que já filtra status 'criado'. */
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

/** Acompanhamento público (link do cliente final): polling de 10s com
 *  placeholderData anterior — refetch não pisca a página. Sem fallback mock:
 *  pedidoId é real (veio do link), mock não faz sentido aqui. */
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
