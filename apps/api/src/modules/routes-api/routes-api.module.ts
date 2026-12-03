import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';
import { GeocodingModule } from '../geocoding/geocoding.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { RateLimiter } from './rate-limiter';
import { RoutesApiController } from './routes-api.controller';
import { RoutesApiService } from './routes-api.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApiKey]),
    GeocodingModule,
    IntegrationsModule, // exports ApiKeyGuard
  ],
  controllers: [RoutesApiController],
  providers: [RoutesApiService, RateLimiter],
})
export class RoutesApiModule {}
