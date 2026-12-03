import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Company } from '../../database/entities/company.entity';
import { Courier } from '../../database/entities/courier.entity';
import { Order } from '../../database/entities/order.entity';
import { RouteStop } from '../../database/entities/route-stop.entity';
import { Route } from '../../database/entities/route.entity';
import { TelemetryPoint } from '../../database/entities/telemetry-point.entity';
import { RoutingModule } from '../routing/routing.module';
import { DispatchController } from './dispatch.controller';
import { DispatchService } from './dispatch.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Company,
      Courier,
      Order,
      Route,
      RouteStop,
      TelemetryPoint,
    ]),
    RoutingModule,
  ],
  controllers: [DispatchController],
  providers: [DispatchService],
})
export class DispatchModule {}
