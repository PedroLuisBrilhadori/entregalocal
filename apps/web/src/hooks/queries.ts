import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { mockEntregadores, mockPedidos, mockRotas } from '../api/mock';
import type { CriarPedidoDto } from '../api/types';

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

export function useRotas() {
  const query = useQuery({
    queryKey: ['rotas', 'empresa-demo'],
    queryFn: api.rotas.list,
    placeholderData: mockRotas,
    retry: false,
  });
  return {
    ...query,
    rotas: query.data ?? mockRotas,
    offline: query.isError,
  };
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
