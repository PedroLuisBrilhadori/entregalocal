import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Courier } from '../../database/entities/courier.entity';
import { DeliveryEvent } from '../../database/entities/delivery-event.entity';
import { Order } from '../../database/entities/order.entity';
import { RouteStop } from '../../database/entities/route-stop.entity';
import { TelemetryPoint } from '../../database/entities/telemetry-point.entity';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';

/** Public tracking link (no auth — see PublicController). */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      DeliveryEvent,
      RouteStop,
      Courier,
      TelemetryPoint,
    ]),
  ],
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
