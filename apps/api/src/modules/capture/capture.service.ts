import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Courier } from '../../database/entities/courier.entity';
import { Order } from '../../database/entities/order.entity';
import { CompaniesService } from '../companies/companies.service';
import { GeocodingService } from '../geocoding/geocoding.service';
import { RoutingService } from '../routing/routing.service';
import type {
  ConfirmCaptureDto,
  DraftWithCoords,
} from './dtos/capture.dto';
import { extractDeliveries } from './extract-deliveries';
import { OcrService } from './ocr.service';

/**
 * Batch capture by photo (marketplace driver persona — and any
 * store that prefers photographing orders over typing): photo → OCR → parser →
 * geocode → editable drafts → confirm creates orders (+optional route).
 */
@Injectable()
export class CaptureService {
  private readonly logger = new Logger(CaptureService.name);

  constructor(
    private readonly ocr: OcrService,
    private readonly geocoding: GeocodingService,
    private readonly companies: CompaniesService,
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(Courier)
    private readonly couriers: Repository<Courier>,
    private readonly routing: RoutingService,
  ) {}

  /** photo (base64) → delivery drafts with coordinates when found */
  async fromPhoto(imageBase64: string): Promise<{
    ocrText: string;
    drafts: DraftWithCoords[];
  }> {
    const text = await this.ocr.textFrom(imageBase64);
    const deliveries = extractDeliveries(text);
    const drafts: DraftWithCoords[] = [];
    for (const d of deliveries) {
      let lat: number | null = null;
      let lon: number | null = null;
      try {
        // 3 attempts: full address → without complement (after '-') → street only
        const variants = [
          d.address,
          d.address.split(' - ')[0],
          d.address.replace(/,\s*\d+.*$/, ''),
        ];
        for (const v of variants) {
          if (lat != null) break;
          const res = await this.geocoding.search(`${v}, Cravinhos, SP`);
          if (res.length > 0) {
            lat = res[0].lat;
            lon = res[0].lon;
          }
        }
      } catch {
        // without geocode the draft proceeds — whoever confirms edits/corrects
      }
      drafts.push({ ...d, lat, lon });
    }
    return { ocrText: text, drafts };
  }

  /**
   * Confirmation of drafts (edited in UI): creates orders and, if
   * requested, already plans the route for the courier (the driver themselves, in
   * driver mode). Route origin = store address (headquarters).
   */
  async confirm(
    companyId: string,
    dto: ConfirmCaptureDto,
  ): Promise<{
    createdOrders: string[];
    route?: { routeId: string; sequence: string[]; durationMin: number };
    ignored: number;
  }> {
    const valid = dto.drafts.filter(
      (r) => r.address?.trim() && r.lat != null && r.lon != null,
    );
    if (valid.length === 0) {
      throw new BadRequestException(
        'no valid drafts — correct addresses without coordinates before confirming',
      );
    }

    const created: string[] = [];
    for (const r of valid) {
      const order = await this.orders.save(
        this.orders.create({
          companyId,
          customerName: r.name?.slice(0, 120) || 'Customer (capture)',
          customerPhone: r.phone?.slice(0, 20) || '(capture)',
          addressText: r.address.slice(0, 200),
          lat: r.lat!,
          lon: r.lon!,
          amountToCollect:
            r.amountToCollect != null ? String(r.amountToCollect) : null,
          status: 'created',
        }),
      );
      created.push(order.id);
    }

    let route:
      | { routeId: string; sequence: string[]; durationMin: number }
      | undefined;
    if (dto.plan && dto.courierId) {
      const company = await this.companies.findOne(companyId);
      const origin =
        company.lat != null && company.lon != null
          ? { lat: company.lat, lon: company.lon }
          : { lat: -21.3403, lon: -47.7292 }; // Cravinhos center (fallback)
      route = await this.routing.plan({
        companyId,
        courierId: dto.courierId,
        orderIds: created,
        origin,
        strategy: dto.strategy,
      });
    }
    return {
      createdOrders: created,
      route,
      ignored: dto.drafts.length - valid.length,
    };
  }

  /** driver's own courier (driver mode) — idempotent */
  async selfCourier(companyId: string, name: string): Promise<Courier> {
    const existing = await this.couriers.findOneBy({ companyId });
    if (existing) return existing;
    return this.couriers.save(
      this.couriers.create({
        companyId,
        name: name || 'Driver',
        phone: '(capture)',
        vehicle: 'motorcycle',
      }),
    );
  }
}
