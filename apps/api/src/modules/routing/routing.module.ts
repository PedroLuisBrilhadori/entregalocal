import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Courier } from '../../database/entities/courier.entity';
import { Order } from '../../database/entities/order.entity';
import { RouteStop } from '../../database/entities/route-stop.entity';
import { Route } from '../../database/entities/route.entity';
import { CompaniesModule } from '../companies/companies.module';
import { OrdersModule } from '../orders/orders.module';
import { CompanyRoutesController } from './company-routes.controller';
import { RoutingController } from './routing.controller';
import { RoutingService } from './routing.service';
import { SequencingService } from './sequencing.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, Route, RouteStop, Courier]),
    OrdersModule,
    CompaniesModule,
  ],
  controllers: [RoutingController, CompanyRoutesController],
  providers: [RoutingService, SequencingService],
  exports: [SequencingService, RoutingService], // used by dispatch and capture
})
export class RoutingModule {}
