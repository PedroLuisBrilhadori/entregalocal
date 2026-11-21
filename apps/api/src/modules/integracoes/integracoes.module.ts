import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';
import { EmpresasModule } from '../empresas/empresas.module';
import { GeocodingModule } from '../geocoding/geocoding.module';
import { PedidosModule } from '../pedidos/pedidos.module';
import { ApiKeyGuard } from './api-key.guard';
import {
  ChavesApiController,
  IntegracoesV1Controller,
} from './integracoes.controller';
import { IntegracoesService } from './integracoes.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApiKey]),
    EmpresasModule,
    PedidosModule,
    GeocodingModule,
  ],
  controllers: [IntegracoesV1Controller, ChavesApiController],
  providers: [IntegracoesService, ApiKeyGuard],
  exports: [ApiKeyGuard], // módulo api-rotas (Routing-as-a-Service)
})
export class IntegracoesModule {}
