import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DeliveryEvent } from '../../database/entities/delivery-event.entity';
import { Order, type OrderStatus } from '../../database/entities/order.entity';
import { CompaniesService } from '../companies/companies.service';
import { CreateOrderDto, type OrderDto, toOrderDto } from './dtos/order.dto';

/** Valid lifecycle transitions (docs/architecture-concept.md §3). */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  created: ['assigned'],
  assigned: ['picked_up', 'failed'],
  picked_up: ['in_transit', 'failed'],
  in_transit: ['delivered', 'failed'],
  delivered: [],
  failed: [],
};

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly repo: Repository<Order>,
    @InjectRepository(DeliveryEvent)
    private readonly events: Repository<DeliveryEvent>,
    private readonly companies: CompaniesService,
  ) {}

  async create(companyId: string, dto: CreateOrderDto): Promise<OrderDto> {
    await this.companies.findOne(companyId); // ensures valid tenant
    const order = await this.repo.save(
      this.repo.create({
        customerName: dto.customerName,
        customerPhone: dto.customerPhone,
        addressText: dto.addressText,
        lat: dto.lat,
        lon: dto.lon,
        amountToCollect:
          dto.amountToCollect != null ? String(dto.amountToCollect) : null,
        notes: dto.notes,
        companyId,
        status: 'created',
      }),
    );
    await this.events.save({
      orderId: order.id,
      type: 'created',
      occurredAt: new Date(),
    });
    return toOrderDto(order);
  }

  async listByCompany(companyId: string): Promise<OrderDto[]> {
    await this.companies.findOne(companyId);
    const orders = await this.repo.find({
      where: { companyId },
      order: { createdAt: 'DESC' },
    });
    return orders.map(toOrderDto);
  }

  async findOne(id: string): Promise<Order> {
    const order = await this.repo.findOneBy({ id });
    if (!order) throw new NotFoundException(`order ${id} not found`);
    return order;
  }

  async advanceStatus(
    id: string,
    nextStatus: OrderStatus,
    meta?: {
      courierId?: string | null;
      lat?: number;
      lon?: number;
      reason?: string;
    },
  ): Promise<OrderDto> {
    const order = await this.findOne(id);
    if (!TRANSITIONS[order.status].includes(nextStatus)) {
      throw new BadRequestException(
        `transition ${order.status} → ${nextStatus} invalid`,
      );
    }
    order.status = nextStatus;
    if (meta?.courierId !== undefined) order.courierId = meta.courierId;
    await this.repo.save(order);
    await this.events.save({
      orderId: order.id,
      type: nextStatus,
      occurredAt: new Date(),
      lat: meta?.lat ?? null,
      lon: meta?.lon ?? null,
      payload: meta?.reason ? { reason: meta.reason } : null,
    });
    return toOrderDto(order);
  }
}
