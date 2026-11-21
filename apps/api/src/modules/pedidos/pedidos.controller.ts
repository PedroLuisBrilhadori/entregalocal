import {
  BadRequestException,
  Body,
  UseGuards,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { PosseEmpresaGuard } from '../auth/posse-empresa.guard';
import type { PedidoStatus } from '../../database/entities/pedido.entity';
import { PedidosService } from './pedidos.service';
import { AtualizarStatusPedidoDto, CriarPedidoDto } from './dtos/pedido.dto';

const STATUS_VALIDOS = [
  'criado',
  'atribuido',
  'coletado',
  'a_caminho',
  'entregue',
  'falhou',
] as const satisfies readonly PedidoStatus[];

@Controller()
@UseGuards(PosseEmpresaGuard)
export class PedidosController {
  constructor(private readonly service: PedidosService) {}

  @Post('empresas/:empresaId/pedidos')
  @HttpCode(201)
  criar(
    @Param('empresaId', ParseUUIDPipe) empresaId: string,
    @Body() dto: CriarPedidoDto,
  ) {
    return this.service.criar(empresaId, dto);
  }

  @Get('empresas/:empresaId/pedidos')
  listar(@Param('empresaId', ParseUUIDPipe) empresaId: string) {
    return this.service.listarDaEmpresa(empresaId);
  }

  @Patch('pedidos/:id/status/:status')
  avancar(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('status') status: string,
    @Body() dto: AtualizarStatusPedidoDto,
  ) {
    if (!STATUS_VALIDOS.includes(status as PedidoStatus)) {
      throw new BadRequestException(`status "${status}" inválido`);
    }
    return this.service.avancarStatus(id, status as PedidoStatus, dto);
  }
}
