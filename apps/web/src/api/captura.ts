import { empresaIdAtual, request } from './client';
import type {
  CapturaConfirmarDto,
  CapturaConfirmarResultado,
  CapturaFotoResultado,
  CapturaStatus,
  Entregador,
  ModoEmpresa,
  ModoPlano,
  PlanoTipo,
} from './types';

/**
 * Rotas de captura por foto + modo/plano da conta
 * (apps/api/src/modules/captura). Mesmo wrapper `request` do client.ts
 * (Authorization quando logado, erro de rede vira mensagem amigável) e a
 * mesma resolução de empresa ativa na hora da chamada.
 */
export const capturaApi = {
  captura: {
    /** GET /captura/status → `{ocr: boolean}` (web mostra aviso quando false) */
    status: () => request<CapturaStatus>('/captura/status'),
    /** POST /captura/foto `{imagemBase64}` → texto OCR + rascunhos.
     *  `imagemBase64` é o base64 PURO (sem prefixo `data:image/...`) — a API
     *  valida a assinatura PNG/JPG e não aceita data URL. */
    foto: (imagemBase64: string) =>
      request<CapturaFotoResultado>('/captura/foto', {
        method: 'POST',
        body: JSON.stringify({ imagemBase64 }),
      }),
    /** POST /captura/confirmar → cria pedidos (+ rota com planejar: true) */
    confirmar: (dto: CapturaConfirmarDto) =>
      request<CapturaConfirmarResultado>('/captura/confirmar', {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
  },
  modoPlano: {
    /** GET /empresas/:empresaId/modo-plano */
    ver: () => request<ModoPlano>(`/empresas/${empresaIdAtual()}/modo-plano`),
    /** POST /empresas/:empresaId/modo `{modo: 'loja'|'motorista'}` */
    definirModo: (modo: ModoEmpresa) =>
      request<{ modo: ModoEmpresa }>(`/empresas/${empresaIdAtual()}/modo`, {
        method: 'POST',
        body: JSON.stringify({ modo }),
      }),
    /** POST /empresas/:empresaId/plano `{tipo: 'diario'|'semanal'|'mensal'}` */
    ativarPlano: (tipo: PlanoTipo) =>
      request<{ planoTipo: PlanoTipo; planoValidoAte: string }>(
        `/empresas/${empresaIdAtual()}/plano`,
        {
          method: 'POST',
          body: JSON.stringify({ tipo }),
        },
      ),
  },
  /** GET /empresas/:empresaId/entregador-proprio?nome= — acha (ou cria) o
   *  entregador próprio da conta; é pra quem a rota da captura é planejada. */
  entregadorProprio: (nome: string) =>
    request<Entregador>(
      `/empresas/${empresaIdAtual()}/entregador-proprio?nome=${encodeURIComponent(nome)}`,
    ),
};
