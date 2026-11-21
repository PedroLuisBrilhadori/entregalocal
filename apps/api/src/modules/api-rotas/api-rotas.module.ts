import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';
import { GeocodingModule } from '../geocoding/geocoding.module';
import { IntegracoesModule } from '../integracoes/integracoes.module';
import { ApiRotasController } from './api-rotas.controller';
import { ApiRotasService } from './api-rotas.service';
import { RateLimiter } from './rate-limiter';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApiKey]),
    GeocodingModule,
    IntegracoesModule, // exporta o ApiKeyGuard
  ],
  controllers: [ApiRotasController],
  providers: [ApiRotasService, RateLimiter],
})
export class ApiRotasModule {}
