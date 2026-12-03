import type { OrderStatus } from '../../../database/entities/order.entity';
import type { RouteStatus } from '../../../database/entities/route.entity';

/**
 * Current position of the courier — only exposed when the order is `in_transit`,
 * the courier consented to sharing, and the last telemetry point
 * is less than 5 min old (LGPD rules, docs/architecture-concept.md §5).
 */
export class CourierPositionDto {
  lat!: number;
  lon!: number;
  at!: string;
}

/**
 * GET /public/orders/:orderId/track response.
 *
 * MINIMUM public fields per LGPD: no phone number, full address,
 * amount, courier name, or internal IDs (route/company/courier).
 */
export class TrackOrderDto {
  orderId!: string;
  customerFirstName!: string;
  status!: OrderStatus;
  updatedAt!: string;
  routeStatus!: RouteStatus | null;
  courierPosition!: CourierPositionDto | null;
  /** from RouteStop of the order in today's route; null if not in route */
  etaMin!: number | null;
}
