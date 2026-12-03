import {
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import type { Order, OrderStatus } from '../../../database/entities/order.entity';

export class OrderDto {
  id!: string;
  companyId!: string;
  customerName!: string;
  customerPhone!: string;
  addressText!: string;
  lat!: number | null;
  lon!: number | null;
  amountToCollect!: number | null;
  notes!: string | null;
  status!: OrderStatus;
  routeId!: string | null;
  courierId!: string | null;
  createdAt!: string;
}

export function toOrderDto(o: Order): OrderDto {
  return {
    id: o.id,
    companyId: o.companyId,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    addressText: o.addressText,
    lat: o.lat ?? null,
    lon: o.lon ?? null,
    amountToCollect: o.amountToCollect != null ? Number(o.amountToCollect) : null,
    notes: o.notes ?? null,
    status: o.status,
    routeId: o.routeId ?? null,
    courierId: o.courierId ?? null,
    createdAt: o.createdAt.toISOString(),
  };
}

export class CreateOrderDto {
  @IsString()
  @MaxLength(120)
  customerName!: string;

  @IsString()
  @MaxLength(20)
  customerPhone!: string;

  @IsString()
  @MaxLength(200)
  addressText!: string;

  @IsLatitude()
  @IsOptional()
  lat?: number;

  @IsLongitude()
  @IsOptional()
  lon?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  amountToCollect?: number;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  notes?: string;
}

export class UpdateOrderStatusDto {
  @IsUUID()
  @IsOptional()
  courierId?: string | null;

  @IsNumber()
  @Min(0)
  @IsOptional()
  lat?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  lon?: number;

  /** reason when status = failed */
  @IsString()
  @IsOptional()
  @MaxLength(200)
  reason?: string;
}
