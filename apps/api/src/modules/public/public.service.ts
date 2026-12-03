import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Courier } from '../../database/entities/courier.entity';
import { DeliveryEvent } from '../../database/entities/delivery-event.entity';
import { Order } from '../../database/entities/order.entity';
import { RouteStop } from '../../database/entities/route-stop.entity';
import { TelemetryPoint } from '../../database/entities/telemetry-point.entity';
import {
  CourierPositionDto,
  TrackOrderDto,
} from './dtos/track-order.dto';

/**
 * Maximum age of the last telemetry point for the courier's position
 * to appear on the public link (5 min — normal batch uploads every 2–5 min,
 * docs/architecture-concept.md §5). Point older than that = `null` in response.
 */
export const POSITION_MAX_AGE_MS = 5 * 60 * 1000;

@Injectable()
export class PublicService {
  constructor(
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(DeliveryEvent)
    private readonly events: Repository<DeliveryEvent>,
    @InjectRepository(RouteStop)
    private readonly stops: Repository<RouteStop>,
    @InjectRepository(Courier)
    private readonly couriers: Repository<Courier>,
    @InjectRepository(TelemetryPoint)
    private readonly telemetry: Repository<TelemetryPoint>,
  ) {}

  /**
   * Minimum order state for the end-customer public link
   * (design §2). Fail-soft: without position/ETA the response proceeds normally
   * with `null` — the public page shows whatever is available.
   */
  async track(orderId: string): Promise<TrackOrderDto> {
    const order = await this.orders.findOneBy({ id: orderId });
    if (!order) throw new NotFoundException(`order ${orderId} not found`);

    // runs in parallel: each piece fails soft (null) on its own
    const [updatedAt, todayStop, courierPosition] = await Promise.all([
      this.lastUpdate(orderId, order.createdAt),
      this.todayRouteStop(orderId),
      this.courierPosition(order),
    ]);

    return {
      orderId: order.id,
      customerFirstName: firstName(order.customerName),
      status: order.status,
      updatedAt,
      routeStatus: todayStop?.route?.status ?? null,
      courierPosition,
      etaMin: todayStop?.etaMin ?? null,
    };
  }

  /** `occurredAt` of the last lifecycle event; falls back to createdAt if none. */
  private async lastUpdate(orderId: string, fallback: Date): Promise<string> {
    const event = await this.events.findOne({
      where: { orderId },
      order: { occurredAt: 'DESC' },
    });
    return (event?.occurredAt ?? fallback).toISOString();
  }

  /**
   * Order stop in TODAY'S route (the "daily backpack"). The order might have
   * stops in routes from previous days — only today's matters for ETA.
   */
  private async todayRouteStop(orderId: string): Promise<RouteStop | null> {
    const today = new Date().toISOString().slice(0, 10);
    const stops = await this.stops.find({
      where: { orderId },
      relations: { route: true },
    });
    return stops.find((s) => s.route?.date === today) ?? null;
  }

  /**
   * Courier position — ONLY when all conditions apply
   * (courier privacy, design §5 / LGPD):
   *   1. order.status == 'in_transit' (outside this the customer doesn't need to see);
   *   2. courier with locationConsent == true;
   *   3. last telemetry point less than POSITION_MAX_AGE_MS old.
   * Any failure → null (fail-soft, without leaking internal state).
   */
  private async courierPosition(
    order: Order,
  ): Promise<CourierPositionDto | null> {
    if (order.status !== 'in_transit' || !order.courierId) return null;

    const courier = await this.couriers.findOneBy({
      id: order.courierId,
    });
    if (!courier?.locationConsent) return null;

    const point = await this.telemetry.findOne({
      where: { courierId: order.courierId },
      order: { capturedAt: 'DESC' },
    });
    if (!point) return null;

    const ageMs = Date.now() - point.capturedAt.getTime();
    if (ageMs > POSITION_MAX_AGE_MS) return null;

    return {
      lat: point.lat,
      lon: point.lon,
      at: point.capturedAt.toISOString(),
    };
  }
}

/** "Alzira Pereira Souza" → "Alzira" (minimum required by LGPD). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}
