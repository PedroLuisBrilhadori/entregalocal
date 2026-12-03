import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TelemetryPoint } from '../../database/entities/telemetry-point.entity';
import { CouriersService } from '../couriers/couriers.service';
import type { TelemetryBatchDto } from './dtos/telemetry-batch.dto';

@Injectable()
export class TelemetryService {
  constructor(
    @InjectRepository(TelemetryPoint)
    private readonly repo: Repository<TelemetryPoint>,
    private readonly couriers: CouriersService,
  ) {}

  /**
   * Receives the batch (2–5 min of points or event trigger). Accepts only
   * from couriers with current consent — repo LGPD rule.
   */
  async recordBatch(dto: TelemetryBatchDto): Promise<{ accepted: number }> {
    await this.couriers.requireConsent(dto.courierId);
    const rows = dto.points.map((p) =>
      this.repo.create({
        courierId: dto.courierId,
        routeId: dto.routeId ?? null,
        lat: p.lat,
        lon: p.lon,
        speedKmh: p.speedKmh ?? null,
        batteryLevel: p.batteryLevel ?? null,
        accuracyM: p.accuracyM ?? null,
        state: p.state ?? null,
        capturedAt: new Date(p.capturedAt),
      }),
    );
    await this.repo.save(rows);
    return { accepted: rows.length };
  }
}
