import { IsOptional, Matches } from 'class-validator';
import type { StopStatus } from '../../../database/entities/route-stop.entity';
import type { Route, RouteStatus } from '../../../database/entities/route.entity';

export class ListRoutesQueryDto {
  /** routes date (default: today) */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date must be in YYYY-MM-DD format',
  })
  date?: string;
}

export class RouteStopDto {
  sequence!: number;
  orderId!: string;
  customerName!: string;
  addressText!: string;
  lat!: number | null;
  lon!: number | null;
  status!: StopStatus;
  etaMin!: number | null;
}

export class RouteDto {
  id!: string;
  date!: string;
  status!: RouteStatus;
  courierId!: string;
  courierName!: string;
  stops!: RouteStopDto[];
  /** highest stop ETA + return to depot (complete journey) */
  estimatedDurationMin!: number;
  /** final leg only: last stop → depot */
  returnMin!: number | null;
}

export function toRouteDto(r: Route): RouteDto {
  const stops = (r.stops ?? [])
    .slice()
    .sort((a, b) => a.sequence - b.sequence)
    .map((s) => ({
      sequence: s.sequence,
      orderId: s.orderId,
      customerName: s.order?.customerName ?? '',
      addressText: s.order?.addressText ?? '',
      lat: s.order?.lat ?? null,
      lon: s.order?.lon ?? null,
      status: s.status,
      etaMin: s.etaMin ?? null,
    }));
  return {
    id: r.id,
    date: r.date, // postgres `date` column already returns as 'YYYY-MM-DD'
    status: r.status,
    courierId: r.courierId,
    courierName: r.courier?.name ?? '',
    stops,
    estimatedDurationMin:
      stops.reduce((m, s) => Math.max(m, s.etaMin ?? 0), 0) +
      (r.returnMin ?? 0),
    returnMin: r.returnMin ?? null,
  };
}
