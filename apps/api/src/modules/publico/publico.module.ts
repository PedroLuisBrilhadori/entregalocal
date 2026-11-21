import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { EventoEntrega } from '../../database/entities/evento-entrega.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { RotaParada } from '../../database/entities/rota-parada.entity';
import { TelemetriaPonto } from '../../database/entities/telemetria-ponto.entity';
import { PublicoController } from './publico.controller';
import { PublicoService } from './publico.service';

/** Link público de acompanhamento (sem auth — ver PublicoController). */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Pedido,
      EventoEntrega,
      RotaParada,
      Entregador,
      TelemetriaPonto,
    ]),
  ],
  controllers: [PublicoController],
  providers: [PublicoService],
})
export class PublicoModule {}
