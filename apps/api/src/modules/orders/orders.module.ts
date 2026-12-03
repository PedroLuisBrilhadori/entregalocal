import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeliveryEvent } from '../../database/entities/delivery-event.entity';
import { Order } from '../../database/entities/order.entity';
import { CompaniesModule } from '../companies/companies.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [TypeOrmModule.forFeature([Order, DeliveryEvent]), CompaniesModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
