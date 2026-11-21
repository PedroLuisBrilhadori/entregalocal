import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GeocodingCache } from '../../database/entities/geocoding-cache.entity';
import { GeocodingController } from './geocoding.controller';
import { GeocodingService } from './geocoding.service';

@Module({
  imports: [TypeOrmModule.forFeature([GeocodingCache])],
  controllers: [GeocodingController],
  providers: [GeocodingService],
  exports: [GeocodingService], // usado pelo módulo de integrações
})
export class GeocodingModule {}
