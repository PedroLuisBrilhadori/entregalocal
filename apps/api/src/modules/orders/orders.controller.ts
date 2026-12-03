import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { OrderStatus } from '../../database/entities/order.entity';
import { CompanyOwnershipGuard } from '../auth/company-ownership.guard';
import { CreateOrderDto, UpdateOrderStatusDto } from './dtos/order.dto';
import { OrdersService } from './orders.service';

const VALID_STATUSES = [
  'created',
  'assigned',
  'picked_up',
  'in_transit',
  'delivered',
  'failed',
] as const satisfies readonly OrderStatus[];

@Controller()
@UseGuards(CompanyOwnershipGuard)
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Post('companies/:companyId/orders')
  @HttpCode(201)
  create(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateOrderDto,
  ) {
    return this.service.create(companyId, dto);
  }

  @Get('companies/:companyId/orders')
  list(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return this.service.listByCompany(companyId);
  }

  @Patch('orders/:id/status/:status')
  advanceStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('status') status: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    if (!VALID_STATUSES.includes(status as OrderStatus)) {
      throw new BadRequestException(`status "${status}" invalid`);
    }
    return this.service.advanceStatus(id, status as OrderStatus, dto);
  }
}
