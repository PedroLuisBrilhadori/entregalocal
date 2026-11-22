import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { capturaApi } from '../api/captura';
import { useSessao } from '../api/auth';
import { EMPRESA_DEMO_ID } from '../api/client';
import type { ModoEmpresa, PlanoTipo } from '../api/types';

/**
 * Modo da conta (loja × motorista) e plano — dirigem o LAYOUT do dashboard
 * (nav, home) sem mudar as APIs. A empresa entra na queryKey para o cache
 * não vazar entre contas, como nos hooks de queries.ts.
 */

/** GET /empresas/:empresaId/modo-plano. Sem sessão (demonstração) a query
 *  fica desabilitada — `data` indefinido faz o layout assumir 'loja', sem
 *  request falso. LOGADO consulta sempre, inclusive na conta demo. */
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

/** POST /empresas/:empresaId/modo — invalida o modo-plano p/ o layout
 *  trocar (nav + home) na hora. */
export function useDefinirModo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (modo: ModoEmpresa) => capturaApi.modoPlano.definirModo(modo),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['modo-plano'] });
    },
  });
}

/** POST /empresas/:empresaId/plano — ativa diário/semanal/mensal (piloto:
 *  só marca vigência) e refresca o card do plano. */
export function useAtivarPlano() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tipo: PlanoTipo) => capturaApi.modoPlano.ativarPlano(tipo),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['modo-plano'] });
    },
  });
}

/** Layout de motorista? (modo 'motorista' na conta — nav enxuta e home
 *  "Meu dia" no lugar do dashboard da loja). Default false: demo, query
 *  carregando ou offline = layout de loja, que é o que sempre existiu. */
export function useLayoutMotorista(): boolean {
  return useModoPlano().data?.modo === 'motorista';
}
