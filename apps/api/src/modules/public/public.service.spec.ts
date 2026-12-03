import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { Courier } from '../../database/entities/courier.entity';
import { DeliveryEvent } from '../../database/entities/delivery-event.entity';
import { Order } from '../../database/entities/order.entity';
import type { RouteStop } from '../../database/entities/route-stop.entity';
import { TelemetryPoint } from '../../database/entities/telemetry-point.entity';
import { PublicService } from './public.service';

/**
 * Unit tests for public tracking: TypeORM repositories mocked with
 * jest.fn() — focus on courier position privacy rules (who
 * sees what, design §5/LGPD) and response fail-soft.
 */

const ORDER_ID = '10000000-0000-4000-8000-000000000001';
const COURIER_ID = '20000000-0000-4000-8000-000000000002';

const TODAY = new Date().toISOString().slice(0, 10);
const YESTERDAY = new Date(Date.now() - 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);

function baseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: ORDER_ID,
    companyId: '30000000-0000-4000-8000-000000000003',
    customerName: 'Alzira Pereira Souza',
    customerPhone: '(16) 99999-0000',
    addressText: 'Rua Tiradentes, 100',
    lat: -21.34,
    lon: -47.73,
    status: 'in_transit',
    routeId: null,
    courierId: COURIER_ID,
    createdAt: new Date('2026-11-21T12:00:00Z'),
    ...overrides,
  } as Order;
}

function consentingCourier(): Courier {
  return {
    id: COURIER_ID,
    companyId: '30000000-0000-4000-8000-000000000003',
    name: 'João Courier',
    phone: '(16) 98888-7777',
    vehicle: 'motorcycle',
    status: 'on_route',
    locationConsent: true,
    consentedAt: new Date('2026-11-20T08:00:00Z'),
    createdAt: new Date('2026-11-01T08:00:00Z'),
  } as Courier;
}

function freshPoint(lat = -21.3403, lon = -47.7292): TelemetryPoint {
  return {
    id: '40000000-0000-4000-8000-000000000004',
    courierId: COURIER_ID,
    routeId: null,
    lat,
    lon,
    capturedAt: new Date(Date.now() - 60 * 1000), // 1 min ago
    receivedAt: new Date(),
  } as TelemetryPoint;
}

function stop(date: string, overrides: Partial<RouteStop> = {}): RouteStop {
  return {
    id: '50000000-0000-4000-8000-000000000005',
    routeId: '60000000-0000-4000-8000-000000000006',
    orderId: ORDER_ID,
    sequence: 2,
    etaMin: 12,
    status: 'en_route',
    route: {
      id: '60000000-0000-4000-8000-000000000006',
      date,
      status: 'in_progress',
    } as RouteStop['route'],
    ...overrides,
  } as RouteStop;
}

function createService() {
  const orders = { findOneBy: jest.fn() };
  const events = { findOne: jest.fn() };
  const stops = { find: jest.fn() };
  const couriers = { findOneBy: jest.fn() };
  const telemetry = { findOne: jest.fn() };
  const service = new PublicService(
    orders as unknown as Repository<Order>,
    events as unknown as Repository<DeliveryEvent>,
    stops as unknown as Repository<RouteStop>,
    couriers as unknown as Repository<Courier>,
    telemetry as unknown as Repository<TelemetryPoint>,
  );
  return { service, orders, events, stops, couriers, telemetry };
}

/** default mocks: in_transit order with consent and fresh point */
function fullScenario(mocks: ReturnType<typeof createService>) {
  mocks.orders.findOneBy.mockResolvedValue(baseOrder());
  mocks.events.findOne.mockResolvedValue(null);
  mocks.stops.find.mockResolvedValue([stop(TODAY)]);
  mocks.couriers.findOneBy.mockResolvedValue(consentingCourier());
  mocks.telemetry.findOne.mockResolvedValue(freshPoint());
}

describe('PublicService.track', () => {
  it('in_transit + consent + fresh point → courier position present', async () => {
    const mocks = createService();
    const point = freshPoint();
    mocks.orders.findOneBy.mockResolvedValue(baseOrder());
    mocks.events.findOne.mockResolvedValue(null);
    mocks.stops.find.mockResolvedValue([stop(TODAY)]);
    mocks.couriers.findOneBy.mockResolvedValue(consentingCourier());
    mocks.telemetry.findOne.mockResolvedValue(point);

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.orderId).toBe(ORDER_ID);
    expect(dto.customerFirstName).toBe('Alzira'); // first name only
    expect(dto.status).toBe('in_transit');
    expect(dto.courierPosition).toEqual({
      lat: point.lat,
      lon: point.lon,
      at: point.capturedAt.toISOString(),
    });
  });

  it('stale telemetry point (10 min) → position null, response remains 200', async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.telemetry.findOne.mockResolvedValue({
      ...freshPoint(),
      capturedAt: new Date(Date.now() - 10 * 60 * 1000),
    });

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.courierPosition).toBeNull();
    expect(dto.status).toBe('in_transit'); // fail-soft: the rest is still there
    expect(dto.etaMin).toBe(12);
  });

  it('courier without consent → position null and telemetry is not even queried', async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.couriers.findOneBy.mockResolvedValue({
      ...consentingCourier(),
      locationConsent: false,
    });

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.courierPosition).toBeNull();
    expect(mocks.telemetry.findOne).not.toHaveBeenCalled();
  });

  it('picked_up status → position null even with fresh point and consent', async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.orders.findOneBy.mockResolvedValue(
      baseOrder({ status: 'picked_up' }),
    );

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.status).toBe('picked_up');
    expect(dto.courierPosition).toBeNull();
    expect(mocks.couriers.findOneBy).not.toHaveBeenCalled();
    expect(mocks.telemetry.findOne).not.toHaveBeenCalled();
  });

  it('no telemetry points → position null (fail-soft)', async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.telemetry.findOne.mockResolvedValue(null);

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.courierPosition).toBeNull();
  });

  it("etaMin and routeStatus come from TODAY's route stop, not from old routes", async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.stops.find.mockResolvedValue([
      stop(YESTERDAY, { etaMin: 99, sequence: 3 }), // yesterday's route: ignore
      stop(TODAY, { etaMin: 12, sequence: 2 }),
    ]);

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.etaMin).toBe(12);
    expect(dto.routeStatus).toBe('in_progress');
  });

  it('order with no route stop today → etaMin and routeStatus null', async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.stops.find.mockResolvedValue([stop(YESTERDAY)]);

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.etaMin).toBeNull();
    expect(dto.routeStatus).toBeNull();
  });

  it("today's stop with etaMin null → etaMin null (does not invent value)", async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.stops.find.mockResolvedValue([
      stop(TODAY, { etaMin: null, sequence: 2 }),
    ]);

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.etaMin).toBeNull();
  });

  it('updatedAt = timestamp of the last event (not createdAt)', async () => {
    const mocks = createService();
    fullScenario(mocks);
    const occurredAt = new Date('2026-11-21T12:34:56Z');
    mocks.events.findOne.mockResolvedValue({
      orderId: ORDER_ID,
      type: 'in_transit',
      occurredAt,
    } as DeliveryEvent);

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.updatedAt).toBe(occurredAt.toISOString());
  });

  it('no events → updatedAt falls back to order createdAt', async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.events.findOne.mockResolvedValue(null);

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.updatedAt).toBe('2026-11-21T12:00:00.000Z');
  });

  it('non-existent order → NotFoundException (404)', async () => {
    const mocks = createService();
    mocks.orders.findOneBy.mockResolvedValue(null);

    await expect(mocks.service.track(ORDER_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('in_transit without courierId → position null without querying anything', async () => {
    const mocks = createService();
    fullScenario(mocks);
    mocks.orders.findOneBy.mockResolvedValue(baseOrder({ courierId: null }));

    const dto = await mocks.service.track(ORDER_ID);

    expect(dto.courierPosition).toBeNull();
    expect(mocks.couriers.findOneBy).not.toHaveBeenCalled();
  });
});
