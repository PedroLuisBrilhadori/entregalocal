import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiKeyGuard, type RequisicaoComEmpresa } from './api-key.guard';
import { IntegracoesService } from './integracoes.service';
import { CriarChaveDto, PedidoExternoDto } from './dtos/integracoes.dto';

/**
 * Superfície pública v1 para sistemas dos comércios (PDV, cardápio digital,
 * ERP). Autenticação por X-API-Key (hash no banco; ver ApiKeyGuard).
 */
@UseGuards(ApiKeyGuard)
@Controller('integracoes/v1')
export class IntegracoesV1Controller {
  constructor(private readonly service: IntegracoesService) {}

  @Post('pedidos')
  @HttpCode(201)
  criarPedido(@Body() dto: PedidoExternoDto, @Req() req: RequisicaoComEmpresa) {
    return this.service.criarPedidoExterno(req.empresaId!, dto);
  }

  @Get('pedidos')
  listarPedidos(
    @Query('status') status: string | undefined,
    @Req() req: RequisicaoComEmpresa,
  ) {
    return this.service.listarPedidosExternos(req.empresaId!, status);
  }
}

/** Gestão de chaves — fica no dashboard (auth de verdade na fase 2). */
@Controller()
export class ChavesApiController {
  constructor(private readonly service: IntegracoesService) {}

  @Post('empresas/:empresaId/chaves-api')
  @HttpCode(201)
  criar(
    @Param('empresaId', ParseUUIDPipe) empresaId: string,
    @Body() dto: CriarChaveDto,
  ) {
    return this.service.criarChave(empresaId, dto.nome);
  }

  @Get('empresas/:empresaId/chaves-api')
  listar(@Param('empresaId', ParseUUIDPipe) empresaId: string) {
    return this.service.listarChaves(empresaId);
  }

  @Delete('chaves-api/:id')
  @HttpCode(200)
  revogar(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.revogar(id);
  }
}
