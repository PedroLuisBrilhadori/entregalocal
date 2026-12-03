/**
 * NestJS API contract (apps/api/src/modules/<mod>/dtos).
 * This file mirrors EXACTLY the agreed DTOs — do not invent fields here;
 * if the API changes, change here and in the DTOs together.
 */

export type OrderStatus =
  | 'created'
  | 'assigned'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'failed';

export type CourierVehicle = 'motorcycle' | 'bicycle' | 'car';

export type CourierStatus = 'offline' | 'available' | 'on_route';

export type RouteStatus = 'planned' | 'in_progress' | 'completed';

export type StopStatus =
  | 'pending'
  | 'en_route'
  | 'arrived'
  | 'delivered'
  | 'failed';

export type SequencingStrategy = 'heuristic' | 'optimal';

export type CompanyMode = 'store' | 'driver';

export type PlanType = 'trial' | 'daily' | 'weekly' | 'monthly';

export interface Order {
  id: string;
  companyId: string;
  customerName: string;
  customerPhone: string;
  addressText: string;
  lat: number | null;
  lon: number | null;
  amountToCollect: number | null;
  notes: string | null;
  status: OrderStatus;
  routeId: string | null;
  courierId: string | null;
  createdAt: string;
}

export interface CreateOrderDto {
  customerName: string;
  customerPhone: string;
  addressText: string;
  /** filled by autocomplete — order is georeferenced from birth */
  lat?: number;
  lon?: number;
  amountToCollect?: number;
  notes?: string;
}

/** GET /geocoding/search — Nominatim proxy (30d cache on API) */
export interface GeocodingResult {
  label: string;
  lat: number;
  lon: number;
  type: string;
}

export interface Courier {
  id: string;
  companyId: string;
  name: string;
  phone: string;
  vehicle: CourierVehicle;
  status: CourierStatus;
  locationConsent: boolean;
}

/** POST /companies/:companyId/couriers — body */
export interface CreateCourierDto {
  name: string;
  phone: string;
  vehicle?: CourierVehicle;
}

// ---------------------------------------------------------------------------
// Routes (GET /companies/:companyId/routes, POST /routes/plan[-batch])
// ---------------------------------------------------------------------------

/** Route stop — GET /companies/:companyId/routes?date=YYYY-MM-DD */
export interface RouteStop {
  sequence: number;
  orderId: string;
  customerName: string;
  addressText: string;
  lat: number | null;
  lon: number | null;
  status: StopStatus;
  /** estimated time to stop (min), counted from origin */
  etaMin: number | null;
}

/** GET /companies/:companyId/routes?date=YYYY-MM-DD */
export interface Route {
  id: string;
  /** route day (YYYY-MM-DD) */
  date: string;
  status: RouteStatus;
  courierId: string;
  courierName: string;
  stops: RouteStop[];
  estimatedDurationMin: number;
  returnMin: number | null;
}

/** POST /routes/plan — body */
export interface PlanRouteDto {
  companyId: string;
  courierId: string;
  orderIds: string[];
  originLat: number;
  originLon: number;
  strategy?: SequencingStrategy;
}

/** POST /routes/plan — result */
export interface PlanRouteResult {
  routeId: string;
  /** ordered sequence of orderIds after optimization */
  sequence: string[];
  durationMin: number;
  strategy: SequencingStrategy;
}

/** POST /routes/plan-batch — body */
export interface PlanBatchDto {
  companyId: string;
  courierIds: string[];
  orderIds: string[];
  originLat: number;
  originLon: number;
  strategy?: SequencingStrategy;
}

/** A route assigned to a courier within a planned batch. */
export interface BatchPlannedRoute {
  courierId: string;
  routeId: string;
  /** ordered sequence of orderIds after optimization */
  sequence: string[];
  durationMin: number;
}

/** POST /routes/plan-batch — result */
export interface PlanBatchResult {
  routes: BatchPlannedRoute[];
  /** count of orderIds that didn't enter any route (e.g. without coordinate) */
  ignored: number;
  strategy: SequencingStrategy;
}

/** DELETE /routes/:id — result */
export interface DeleteRouteResult {
  id: string;
  deleted: boolean;
  /** how many stop orders went back to 'created' */
  revertedOrders: number;
}

// ---------------------------------------------------------------------------
// Photo capture + mode/plan (apps/api/src/modules/capture) — same API
// for store and marketplace driver, distinct web layouts.
// ---------------------------------------------------------------------------

/** GET /companies/:companyId/mode-plan */
export interface ModePlan {
  mode: CompanyMode;
  planType: PlanType;
  planValidUntil: string | null;
  planActive: boolean;
}

/** GET /capture/status — server OCR health */
export interface CaptureStatus {
  ocr: boolean;
}

/** delivery extracted from photo (POST /capture/photo) — lat null = whoever
 *  confirms needs to edit address and search coordinate on map. */
export interface CaptureDraft {
  name: string | null;
  address: string;
  /** OCR text snippet where draft came from (proof for verification) */
  raw: string;
  lat: number | null;
  lon: number | null;
}

/** POST /capture/photo — result */
export interface CapturePhotoResult {
  ocrText: string;
  drafts: CaptureDraft[];
}

/** POST /capture/confirm — draft already edited in UI */
export interface ConfirmDraftDto {
  name?: string | null;
  address: string;
  phone?: string | null;
  lat?: number | null;
  lon?: number | null;
  amountToCollect?: number | null;
}

/** POST /capture/confirm — body */
export interface CaptureConfirmDto {
  companyId: string;
  drafts: ConfirmDraftDto[];
  /** plan route on confirmation (1 click from batch to route) */
  plan?: boolean;
  courierId?: string;
  strategy?: SequencingStrategy;
}

/** route created along with orders (plan: true) */
export interface CaptureRoute {
  routeId: string;
  /** ordered sequence of orderIds after optimization */
  sequence: string[];
  durationMin: number;
}

/** POST /capture/confirm — result */
export interface CaptureConfirmResult {
  createdOrders: string[];
  route?: CaptureRoute;
  /** drafts that didn't become orders (e.g. without coordinate) */
  ignored: number;
}

// ---------------------------------------------------------------------------
// Public tracking (GET /public/orders/:orderId/track) — link sent by
// commerce via WhatsApp; without login, order UUID is the secret.
// ---------------------------------------------------------------------------

/** Courier position — only comes with status='in_transit' + consent +
 *  last point <5 min (LGPD). Otherwise API returns null. */
export interface CourierPosition {
  lat: number;
  lon: number;
  at: string;
}

export interface TrackOrder {
  orderId: string;
  customerFirstName: string;
  status: OrderStatus;
  updatedAt: string;
  routeStatus: RouteStatus | null;
  courierPosition: CourierPosition | null;
  /** from today's route stop; null if order is not on route */
  etaMin: number | null;
}
