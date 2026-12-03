import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { Repository } from 'typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';
import { CompaniesService } from '../companies/companies.service';
import { GeocodingService } from '../geocoding/geocoding.service';
import type { OrderDto } from '../orders/dtos/order.dto';
import { OrdersService } from '../orders/orders.service';
import { ApiKeyGuard } from './api-key.guard';
import type { ExternalOrderDto } from './dtos/integrations.dto';

export class CreatedApiKeyDto {
  id!: string;
  name!: string;
  /** shown ONCE — we only keep the hash */
  key!: string;
}

@Injectable()
export class IntegrationsService {
  constructor(
    @InjectRepository(ApiKey)
    private readonly keys: Repository<ApiKey>,
    private readonly companies: CompaniesService,
    private readonly orders: OrdersService,
    private readonly geocoding: GeocodingService,
  ) {}

  async createKey(companyId: string, name: string): Promise<CreatedApiKeyDto> {
    await this.companies.findOne(companyId);
    const key = `el_${randomBytes(24).toString('base64url')}`;
    const entity = await this.keys.save(
      this.keys.create({
        companyId,
        name,
        keyHash: ApiKeyGuard.hash(key),
        prefix: key.slice(0, 11),
      }),
    );
    return { id: entity.id, name, key };
  }

  async listKeys(companyId: string) {
    await this.companies.findOne(companyId);
    const keys = await this.keys.find({
      where: { companyId },
      order: { createdAt: 'DESC' },
    });
    // never returns hash nor key — only the identifiable prefix
    return keys.map((k) => ({
      id: k.id,
      name: k.name,
      prefix: k.prefix,
      active: k.active,
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
    }));
  }

  async revoke(id: string) {
    const apiKey = await this.keys.findOneBy({ id });
    if (!apiKey) throw new NotFoundException(`api key ${id} not found`);
    apiKey.active = false;
    await this.keys.save(apiKey);
    return { revoked: true };
  }

  /**
   * Order coming from a partner system. Without lat/lon, resolves the address via
   * geocoding (30d cache) so the order is eligible for routing from birth.
   */
  async createExternalOrder(
    companyId: string,
    dto: ExternalOrderDto,
  ): Promise<OrderDto & { geocoded: boolean }> {
    await this.companies.findOne(companyId);
    let lat: number | undefined;
    let lon: number | undefined;
    try {
      // suffix "Cravinhos, SP" improves Nominatim precision in the pilot
      const results = await this.geocoding.search(
        `${dto.addressText}, Cravinhos, SP`,
      );
      if (results.length > 0) {
        lat = results[0].lat;
        lon = results[0].lon;
      }
    } catch {
      // geocoding is optional: order enters without coordinates and the dashboard warns
    }
    const order = await this.orders.create(companyId, {
      customerName: dto.customerName,
      customerPhone: dto.customerPhone,
      addressText: dto.addressText,
      lat,
      lon,
      // R$ 0.00 in dashboard would mean "free" — without partner value,
      // the field stays null ("—" in UI) and the merchant fills it if they want
      amountToCollect: dto.amountToCollect,
      notes: dto.externalRef
        ? `[ref ${dto.externalRef}]${dto.notes ? ' ' + dto.notes : ''}`
        : dto.notes,
    });
    return { ...order, geocoded: lat != null && lon != null };
  }

  async listExternalOrders(
    companyId: string,
    status?: string,
  ): Promise<OrderDto[]> {
    const orders = await this.orders.listByCompany(companyId);
    if (!status) return orders;
    return orders.filter((o) => o.status === status);
  }
}
