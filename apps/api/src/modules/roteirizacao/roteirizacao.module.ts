import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Pedido } from '../../database/entities/pedido.entity';
import { Rota } from '../../database/entities/rota.entity';
import { RotaParada } from '../../database/entities/rota-parada.entity';
import { PedidosModule } from '../pedidos/pedidos.module';
import { RoteirizacaoController } from './roteirizacao.controller';
import { RoteirizacaoService } from './roteirizacao.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Pedido, Rota, RotaParada]),
    PedidosModule,
  ],
  controllers: [RoteirizacaoController],
  providers: [RoteirizacaoService],
})
export class RoteirizacaoModule {}
