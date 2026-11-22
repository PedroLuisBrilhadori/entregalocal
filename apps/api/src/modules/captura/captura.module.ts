import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Empresa } from '../../database/entities/empresa.entity';
import { Entregador } from '../../database/entities/entregador.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { EmpresasModule } from '../empresas/empresas.module';
import { GeocodingModule } from '../geocoding/geocoding.module';
import { RoteirizacaoModule } from '../roteirizacao/roteirizacao.module';
import { CapturaController, EntregadorProprioController } from './captura.controller';
import { ModoPlanoController } from './modo-plano.controller';
import { CapturaService } from './captura.service';
import { OcrService } from './ocr.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Pedido, Entregador, Empresa]),
    GeocodingModule,
    EmpresasModule,
    RoteirizacaoModule,
  ],
  controllers: [CapturaController, EntregadorProprioController, ModoPlanoController],
  providers: [CapturaService, OcrService],
})
export class CapturaModule {}
