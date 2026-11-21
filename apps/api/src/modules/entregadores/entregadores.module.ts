import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { Rota } from '../../database/entities/rota.entity';
import { EmpresasModule } from '../empresas/empresas.module';
import { EntregadoresController } from './entregadores.controller';
import { EntregadoresService } from './entregadores.service';

@Module({
  imports: [TypeOrmModule.forFeature([Entregador, Rota]), EmpresasModule],
  controllers: [EntregadoresController],
  providers: [EntregadoresService],
  exports: [EntregadoresService],
})
export class EntregadoresModule {}
