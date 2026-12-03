import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Company } from '../../database/entities/company.entity';
import { Courier } from '../../database/entities/courier.entity';
import { Order } from '../../database/entities/order.entity';
import { RouteStop } from '../../database/entities/route-stop.entity';
import { Route } from '../../database/entities/route.entity';
import { TelemetryPoint } from '../../database/entities/telemetry-point.entity';
import { SequencingService } from '../routing/sequencing.service';
import {
  type CandidateResult,
  evaluateCandidate,
  recommend,
} from './scenarios';

/** telemetry older than this = courier "without position" (stays at store) */
const POSITION_MAX_AGE_MS = 15 * 60 * 1000;

@Injectable()
export class DispatchService {
  private readonly logger = new Logger(DispatchService.name);

  constructor(
    @InjectRepository(Company)
    private readonly companies: Repository<Company>,
    @InjectRepository(Courier)
    private readonly couriers: Repository<Courier>,
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(Route)
    private readonly routes: Repository<Route>,
    @InjectRepository(RouteStop)
    private readonly stops: Repository<RouteStop>,
    @InjectRepository(TelemetryPoint)
    private readonly telemetry: Repository<TelemetryPoint>,
    private readonly sequencing: SequencingService,
  ) {}

  /**
   * Decides what to do with a ready order: divert someone on route to
   * the store (scenario B), wait for natural return (A) or send an
   * available one. Evaluates ALL active couriers of the company.
   */
  async evaluateReload(companyId: string, newOrderId: string) {
    const company = await this.companies.findOneBy({ id: companyId });
    if (!company) throw new NotFoundException(`company ${companyId} not found`);

    const newOrder = await this.orders.findOneBy({
      id: newOrderId,
      companyId,
    });
    if (!newOrder) throw new NotFoundException(`order ${newOrderId} not found`);
    if (newOrder.lat == null || newOrder.lon == null) {
      throw new BadRequestException(
        'new order without coordinates — geocode before dispatching',
      );
    }

    const activeCouriers = await this.couriers.find({
      where: { companyId, status: In(['on_route', 'available']) },
    });
    if (activeCouriers.length === 0) {
      throw new BadRequestException('no active couriers to dispatch');
    }

    const today = new Date().toISOString().slice(0, 10);
    const readyInSec =
      newOrder.readyAt != null
        ? (newOrder.readyAt.getTime() - Date.now()) / 1000
        : 0;

    const results: CandidateResult[] = [];
    for (const c of activeCouriers) {
      const remaining = await this.remainingDestinations(c.id, today);
      const position = await this.currentPosition(c, company);
      // points: [store, position, ...remaining, new]
      const points = [
        { lat: company.lat!, lon: company.lon! },
        position,
        ...remaining.map((o) => ({ lat: o.lat!, lon: o.lon! })),
        { lat: newOrder.lat, lon: newOrder.lon },
      ];
      let matrix: number[][];
      try {
        matrix = await this.sequencing.timeMatrix(points);
      } catch (err) {
        this.logger.warn(`matrix failed for ${c.name}: ${String(err)}`);
        continue;
      }
      results.push(
        evaluateCandidate({
          courierId: c.id,
          name: c.name,
          matrix,
          remaining: remaining.map((_, i) => 2 + i),
          newIdx: points.length - 1,
          readyInSec,
        }),
      );
    }

    const best = recommend(results);
    return {
      companyId,
      newOrderId,
      newOrderCustomer: newOrder.customerName,
      recommended: best,
      candidates: results.sort((a, b) => a.score - b.score),
    };
  }

  /** today's stops not yet delivered (orders with coords) */
  private async remainingDestinations(courierId: string, today: string) {
    const route = await this.routes.findOne({
      where: { courierId, date: today },
      relations: { stops: { order: true } },
      order: { createdAt: 'DESC' },
    });
    if (!route) return [];
    return (route.stops ?? [])
      .filter((s) => ['pending', 'en_route'].includes(s.status))
      .filter((s) => s.order?.lat != null && s.order?.lon != null)
      .map((s) => s.order!);
  }

  /** last telemetry point; without recent reading, assumes store */
  private async currentPosition(c: Courier, company: Company) {
    const latest = await this.telemetry.findOne({
      where: { courierId: c.id },
      order: { capturedAt: 'DESC' },
    });
    if (
      latest &&
      Date.now() - latest.capturedAt.getTime() < POSITION_MAX_AGE_MS
    ) {
      return { lat: latest.lat, lon: latest.lon };
    }
    return { lat: company.lat!, lon: company.lon! };
  }
}
