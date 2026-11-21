import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetriaPonto } from '../../database/entities/telemetria-ponto.entity';
import { EntregadoresModule } from '../entregadores/entregadores.module';
import { TelemetriaController } from './telemetria.controller';
import { TelemetriaService } from './telemetria.service';

@Module({
  imports: [TypeOrmModule.forFeature([TelemetriaPonto]), EntregadoresModule],
  controllers: [TelemetriaController],
  providers: [TelemetriaService],
})
export class TelemetriaModule {}
