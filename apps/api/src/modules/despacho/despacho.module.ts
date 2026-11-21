import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Empresa } from '../../database/entities/empresa.entity';
import { Entregador } from '../../database/entities/entregador.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { Rota } from '../../database/entities/rota.entity';
import { RotaParada } from '../../database/entities/rota-parada.entity';
import { TelemetriaPonto } from '../../database/entities/telemetria-ponto.entity';
import { RoteirizacaoModule } from '../roteirizacao/roteirizacao.module';
import { DespachoController } from './despacho.controller';
import { DespachoService } from './despacho.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Empresa,
      Entregador,
      Pedido,
      Rota,
      RotaParada,
      TelemetriaPonto,
    ]),
    RoteirizacaoModule,
  ],
  controllers: [DespachoController],
  providers: [DespachoService],
})
export class DespachoModule {}
