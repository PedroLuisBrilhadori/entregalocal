import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';
import { CompaniesModule } from '../companies/companies.module';
import { GeocodingModule } from '../geocoding/geocoding.module';
import { OrdersModule } from '../orders/orders.module';
import { ApiKeyGuard } from './api-key.guard';
import {
  ApiKeysController,
  IntegrationsV1Controller,
} from './integrations.controller';
import { IntegrationsService } from './integrations.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApiKey]),
    CompaniesModule,
    OrdersModule,
    GeocodingModule,
  ],
  controllers: [IntegrationsV1Controller, ApiKeysController],
  providers: [IntegrationsService, ApiKeyGuard],
  exports: [ApiKeyGuard], // routes-api module (Routing-as-a-Service)
})
export class IntegrationsModule {}
