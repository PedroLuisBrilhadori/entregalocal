import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventoEntrega } from '../../database/entities/evento-entrega.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { EmpresasModule } from '../empresas/empresas.module';
import { PedidosController } from './pedidos.controller';
import { PedidosService } from './pedidos.service';

@Module({
  imports: [TypeOrmModule.forFeature([Pedido, EventoEntrega]), EmpresasModule],
  controllers: [PedidosController],
  providers: [PedidosService],
  exports: [PedidosService],
})
export class PedidosModule {}
