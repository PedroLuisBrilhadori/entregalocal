import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Courier } from '../../database/entities/courier.entity';
import { Order } from '../../database/entities/order.entity';
import { RouteStop } from '../../database/entities/route-stop.entity';
import { Route } from '../../database/entities/route.entity';
import { CompaniesService } from '../companies/companies.service';
import { OrdersService } from '../orders/orders.service';
import { type RouteDto, toRouteDto } from './dtos/list-routes.dto';
import {
  type Point,
  sequenceExact,
  sequenceRoute,
  sequenceSector,
  type SequencingStrategy,
  sweepPartition,
} from './sequencing';
import { SequencingService } from './sequencing.service';

@Injectable()
export class RoutingService {
  private readonly logger = new Logger(RoutingService.name);

  constructor(
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
    @InjectRepository(Route)
    private readonly routes: Repository<Route>,
    @InjectRepository(RouteStop)
    private readonly stops: Repository<RouteStop>,
    @InjectRepository(Courier)
    private readonly couriersRepo: Repository<Courier>,
    private readonly orders: OrdersService,
    private readonly companies: CompaniesService,
    private readonly sequencing: SequencingService,
  ) {}

  /**
   * Builds today's route: time matrix (OSRM when up; otherwise falls back to
   * euclidean at ~40 km/h — small town, works for demo) + sequencing
   * nearest-neighbor + 2-opt (design §4).
   */
  async plan(input: {
    companyId: string;
    courierId: string;
    orderIds: string[];
    origin: Point;
    strategy?: SequencingStrategy;
  }): Promise<{
    routeId: string;
    sequence: string[];
    durationMin: number;
    strategy: SequencingStrategy;
  }> {
    const validOrders = await this.loadValidOrders(
      input.companyId,
      input.orderIds,
    );

    // index 0 = origin (the store); 1..n = stops
    const points: Point[] = [
      input.origin,
      ...validOrders.map((o) => ({ lat: o.lat!, lon: o.lon! })),
    ];
    const matrix = await this.sequencing.timeMatrix(points);
    // 'optimal' = exact Held-Karp (≤15 stops); 'heuristic' = NN + 2-opt
    const seq =
      input.strategy === 'optimal'
        ? sequenceExact(matrix)
        : sequenceRoute(matrix);

    const materialized = await this.materializeRoute({
      companyId: input.companyId,
      courierId: input.courierId,
      matrix,
      sequence: seq,
      orders: validOrders,
    });
    return { ...materialized, strategy: input.strategy ?? 'heuristic' };
  }

  /**
   * Multi-courier batch: N orders → K couriers. Partitioning by
   * angular sweep (contiguous sectors balancing estimated time) and,
   * per sector, the same nearest-neighbor + 2-opt sequencing as plan.
   * A single OSRM call for the complete matrix.
   */
  async planBatch(input: {
    companyId: string;
    courierIds: string[];
    orderIds: string[];
    origin: Point;
    strategy?: SequencingStrategy;
  }): Promise<{
    routes: {
      courierId: string;
      routeId: string;
      sequence: string[];
      durationMin: number;
    }[];
    ignored: number;
    strategy: SequencingStrategy;
  }> {
    if (new Set(input.courierIds).size !== input.courierIds.length) {
      throw new BadRequestException('courierIds contains duplicates');
    }
    await this.requireCompanyCouriers(input.companyId, input.courierIds);

    const validOrders = await this.loadValidOrders(
      input.companyId,
      input.orderIds,
    );

    // index 0 = origin; 1..n = stops (same order as `validOrders`)
    const stopPoints = validOrders.map((o) => ({ lat: o.lat!, lon: o.lon! }));
    const matrix = await this.sequencing.timeMatrix([
      input.origin,
      ...stopPoints,
    ]);
    const sectors = sweepPartition(
      input.origin,
      stopPoints,
      matrix,
      input.courierIds.length,
    );

    const strategy = input.strategy ?? 'heuristic';
    const routes = [];
    for (let s = 0; s < sectors.length; s++) {
      const { sequence } = sequenceSector(matrix, sectors[s], strategy);
      const materialized = await this.materializeRoute({
        companyId: input.companyId,
        courierId: input.courierIds[s],
        matrix,
        sequence,
        orders: validOrders,
      });
      routes.push({ courierId: input.courierIds[s], ...materialized });
    }

    return {
      routes,
      ignored: input.orderIds.length - validOrders.length,
      strategy,
    };
  }

  /** Routes of the day for dashboard (default: today), createdAt DESC. */
  async listByCompany(companyId: string, date?: string): Promise<RouteDto[]> {
    await this.companies.findOne(companyId); // ensures valid tenant
    const day = date ?? new Date().toISOString().slice(0, 10);
    const routes = await this.routes.find({
      where: { companyId, date: day },
      relations: { courier: true, stops: { order: true } },
      order: { createdAt: 'DESC' },
    });
    return routes.map(toRouteDto);
  }

  /**
   * Deletes route and returns stop orders to 'created', without
   * courier — replacement for planning (accumulated test data
   * etc.). DIRECT update in repo (does not pass through advanceStatus, which requires
   * lifecycle sequence): here the final effect is what matters, and
   * repeating the call changes nothing (404 on the second).
   */
  async remove(
    id: string,
    opts?: { allowedCompanyId?: string },
  ): Promise<{
    id: string;
    deleted: boolean;
    revertedOrders: number;
  }> {
    const route = await this.routes.findOne({
      where: { id },
      relations: { stops: true },
    });
    if (!route) {
      throw new NotFoundException(`route ${id} not found`);
    }
    // ownership: logged-in only deletes route of own company (demo mode = no check)
    if (opts?.allowedCompanyId && route.companyId !== opts.allowedCompanyId) {
      throw new ForbiddenException('resource from another company');
    }

    const orderIds = (route.stops ?? []).map((s) => s.orderId);
    if (orderIds.length > 0) {
      await this.ordersRepo.update(
        { id: In(orderIds) },
        { status: 'created', courierId: null, routeId: null },
      );
    }
    await this.stops.delete({ routeId: route.id });
    await this.routes.delete(route.id);

    this.logger.log(
      `route ${route.id} deleted — ${orderIds.length} order(s) back to 'created'`,
    );
    return { id, deleted: true, revertedOrders: orderIds.length };
  }

  /**
   * Company orders WITH coordinates — others are ignored with warn
   * (other company IDs, non-existent, or without geocode).
   */
  private async loadValidOrders(
    companyId: string,
    orderIds: string[],
  ): Promise<Order[]> {
    const list = await this.ordersRepo.find({
      where: { id: In(orderIds), companyId },
    });
    const valid = list.filter((o) => o.lat != null && o.lon != null);
    if (valid.length < 1) {
      throw new BadRequestException(
        'no valid orders (other company IDs, non-existent, or without coordinates)',
      );
    }
    if (valid.length !== orderIds.length) {
      this.logger.warn(
        `${orderIds.length - valid.length} orders ignored in planning`,
      );
    }
    return valid;
  }

  /** Couriers must exist AND belong to the company (multi-tenant rule). */
  private async requireCompanyCouriers(
    companyId: string,
    ids: string[],
  ): Promise<void> {
    const found = await this.couriersRepo.find({
      where: { id: In(ids), companyId },
    });
    if (found.length !== ids.length) {
      const foundSet = new Set(found.map((c) => c.id));
      const missing = ids.filter((id) => !foundSet.has(id));
      throw new BadRequestException(
        `couriers not found in this company: ${missing.join(', ')}`,
      );
    }
  }

  /**
   * Persists Route + RouteStop in the given sequence (complete matrix indices;
   * 0 = origin) with accumulated ETA, and advances sequence orders to
   * 'assigned' — same effect as simple planning.
   */
  private async materializeRoute(input: {
    companyId: string;
    courierId: string;
    matrix: number[][];
    sequence: number[];
    /** orders[i] ↔ matrix index i+1 */
    orders: Order[];
  }): Promise<{ routeId: string; sequence: string[]; durationMin: number }> {
    const today = new Date().toISOString().slice(0, 10);
    const route = await this.routes.save(
      this.routes.create({
        companyId: input.companyId,
        courierId: input.courierId,
        date: today,
        status: 'planned',
      }),
    );

    // stops in sequence order, with accumulated ETA from origin
    let t = 0;
    let prev = 0;
    const stops: RouteStop[] = [];
    for (let i = 1; i < input.sequence.length; i++) {
      const idx = input.sequence[i];
      t += input.matrix[prev][idx];
      stops.push(
        this.stops.create({
          routeId: route.id,
          orderId: input.orders[idx - 1].id,
          sequence: i,
          etaMin: Math.round(t / 60),
        }),
      );
      prev = idx;
    }
    await this.stops.save(stops);

    // business rule: the journey ends back at the depot — total duration
    // (what the merchant sees) includes the final leg
    const returnSec =
      stops.length > 0
        ? input.matrix[input.sequence[input.sequence.length - 1]][0]
        : 0;
    route.returnMin = Math.round(returnSec / 60);
    await this.routes.save(route);

    const routeOrders = stops.map(
      (s) => input.orders.find((o) => o.id === s.orderId)!,
    );
    for (const o of routeOrders) {
      await this.orders.advanceStatus(o.id, 'assigned', {
        courierId: input.courierId,
      });
    }

    return {
      routeId: route.id,
      sequence: stops.map((s) => s.orderId),
      durationMin: Math.round((t + returnSec) / 60),
    };
  }
}
