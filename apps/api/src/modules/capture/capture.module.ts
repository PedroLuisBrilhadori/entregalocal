import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Company } from '../../database/entities/company.entity';
import { Courier } from '../../database/entities/courier.entity';
import { Order } from '../../database/entities/order.entity';
import { CompaniesModule } from '../companies/companies.module';
import { GeocodingModule } from '../geocoding/geocoding.module';
import { RoutingModule } from '../routing/routing.module';
import {
  CaptureController,
  SelfCourierController,
} from './capture.controller';
import { CaptureService } from './capture.service';
import { ModePlanController } from './mode-plan.controller';
import { OcrService } from './ocr.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, Courier, Company]),
    GeocodingModule,
    CompaniesModule,
    RoutingModule,
  ],
  controllers: [CaptureController, SelfCourierController, ModePlanController],
  providers: [CaptureService, OcrService],
})
export class CaptureModule {}
