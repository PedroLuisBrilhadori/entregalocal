import { currentCompanyId, request } from './client';
import type {
  CaptureConfirmDto,
  CaptureConfirmResult,
  CapturePhotoResult,
  CaptureStatus,
  CompanyMode,
  Courier,
  ModePlan,
  PlanType,
} from './types';

/**
 * Photo capture routes + account mode/plan
 * (apps/api/src/modules/capture). Same `request` wrapper as client.ts
 * (Authorization when logged in, network error becomes friendly message) and
 * same active company resolution at call time.
 */
export const captureApi = {
  capture: {
    /** GET /capture/status → `{ocr: boolean}` (web shows warning when false) */
    status: () => request<CaptureStatus>('/capture/status'),
    /** POST /capture/photo `{imageBase64}` → OCR text + drafts.
     *  `imageBase64` is PURE base64 (without `data:image/...` prefix) — API
     *  validates PNG/JPG signature and does not accept data URLs. */
    photo: (imageBase64: string) =>
      request<CapturePhotoResult>('/capture/photo', {
        method: 'POST',
        body: JSON.stringify({ imageBase64 }),
      }),
    /** POST /capture/confirm → creates orders (+ route with plan: true) */
    confirm: (dto: CaptureConfirmDto) =>
      request<CaptureConfirmResult>('/capture/confirm', {
        method: 'POST',
        body: JSON.stringify(dto),
      }),
  },
  modePlan: {
    /** GET /companies/:companyId/mode-plan */
    get: () => request<ModePlan>(`/companies/${currentCompanyId()}/mode-plan`),
    /** POST /companies/:companyId/mode `{mode: 'store'|'driver'}` */
    setMode: (mode: CompanyMode) =>
      request<{ mode: CompanyMode }>(`/companies/${currentCompanyId()}/mode`, {
        method: 'POST',
        body: JSON.stringify({ mode }),
      }),
    /** POST /companies/:companyId/plan `{type: 'daily'|'weekly'|'monthly'}` */
    activatePlan: (type: PlanType) =>
      request<{ planType: PlanType; planValidUntil: string }>(
        `/companies/${currentCompanyId()}/plan`,
        {
          method: 'POST',
          body: JSON.stringify({ type }),
        },
      ),
  },
  /** GET /companies/:companyId/self-courier?name= — finds (or creates)
   *  the account's own courier; who the capture route is planned for. */
  selfCourier: (name: string) =>
    request<Courier>(
      `/companies/${currentCompanyId()}/self-courier?name=${encodeURIComponent(name)}`,
    ),
};
