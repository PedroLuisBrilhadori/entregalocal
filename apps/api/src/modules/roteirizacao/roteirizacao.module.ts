import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { Rota } from '../../database/entities/rota.entity';
import { RotaParada } from '../../database/entities/rota-parada.entity';
import { EmpresasModule } from '../empresas/empresas.module';
import { PedidosModule } from '../pedidos/pedidos.module';
import { RoteirizacaoController } from './roteirizacao.controller';
import { RotasDaEmpresaController } from './rotas-empresa.controller';
import { RoteirizacaoService } from './roteirizacao.service';
import { SequenciamentoService } from './sequenciamento.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Pedido, Rota, RotaParada, Entregador]),
    PedidosModule,
    EmpresasModule,
  ],
  controllers: [RoteirizacaoController, RotasDaEmpresaController],
  providers: [RoteirizacaoService, SequenciamentoService],
  exports: [SequenciamentoService, RoteirizacaoService], // used by dispatch and capture
})
export class RoteirizacaoModule {}
