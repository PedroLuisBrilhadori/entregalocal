import {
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
import { EntregadoresService } from './entregadores.service';
import {
  AtualizarStatusEntregadorDto,
  ConsentimentoDto,
  CriarEntregadorDto,
  toEntregadorDto,
} from './dtos/entregador.dto';

@Controller()
@UseGuards(PosseEmpresaGuard)
export class EntregadoresController {
  constructor(private readonly service: EntregadoresService) {}

  @Post('empresas/:empresaId/entregadores')
  @HttpCode(201)
  criar(
    @Param('empresaId', ParseUUIDPipe) empresaId: string,
    @Body() dto: CriarEntregadorDto,
  ) {
    return this.service.criar(empresaId, dto);
  }

  @Get('empresas/:empresaId/entregadores')
  listar(@Param('empresaId', ParseUUIDPipe) empresaId: string) {
    return this.service.listarDaEmpresa(empresaId);
  }

  @Get('entregadores/:id')
  async buscar(@Param('id', ParseUUIDPipe) id: string) {
    return toEntregadorDto(await this.service.buscar(id));
  }

  /** rota de hoje — consumido pelo app do motoboy */
  @Get('entregadores/:id/rota-hoje')
  rotaHoje(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.rotaHoje(id);
  }

  @Patch('entregadores/:id/consentimento')
  consentimento(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConsentimentoDto,
  ) {
    return this.service.registrarConsentimento(id, dto);
  }

  @Patch('entregadores/:id/status')
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarStatusEntregadorDto,
  ) {
    return this.service.atualizarStatus(id, dto.status);
  }
}
