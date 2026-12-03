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
 * Photo capture routes + account mode/plan
 * (apps/api/src/modules/captura). Same `request` wrapper as client.ts
 * (Authorization when logged in, network error becomes friendly message) and
 * same active company resolution at call time.
 */
export const capturaApi = {
  captura: {
    /** GET /captura/status → `{ocr: boolean}` (web shows warning when false) */
    status: () => request<CapturaStatus>('/captura/status'),
    /** POST /captura/foto `{imagemBase64}` → OCR text + drafts.
     *  `imagemBase64` is PURE base64 (without `data:image/...` prefix) — API
     *  validates PNG/JPG signature and does not accept data URLs. */
    foto: (imagemBase64: string) =>
      request<CapturaFotoResultado>('/captura/foto', {
        method: 'POST',
        body: JSON.stringify({ imagemBase64 }),
      }),
    /** POST /captura/confirmar → creates orders (+ route with planejar: true) */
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
  /** GET /empresas/:empresaId/entregador-proprio?nome= — finds (or creates)
   *  the account's own driver; who the capture route is planned for. */
  entregadorProprio: (nome: string) =>
    request<Entregador>(
      `/empresas/${empresaIdAtual()}/entregador-proprio?nome=${encodeURIComponent(nome)}`,
    ),
};
