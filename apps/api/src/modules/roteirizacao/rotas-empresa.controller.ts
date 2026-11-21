import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { PosseEmpresaGuard } from '../auth/posse-empresa.guard';
import { ListarRotasQueryDto } from './dtos/listar-rotas.dto';
import { RoteirizacaoService } from './roteirizacao.service';

/** listagem de rotas p/ o dashboard (endpoint vive no módulo de roteirização) */
@Controller('empresas/:empresaId/rotas')
@UseGuards(PosseEmpresaGuard)
export class RotasDaEmpresaController {
  constructor(private readonly service: RoteirizacaoService) {}

  @Get()
  listar(
    @Param('empresaId', ParseUUIDPipe) empresaId: string,
    @Query() query: ListarRotasQueryDto,
  ) {
    return this.service.listarRotasDaEmpresa(empresaId, query.data);
  }
}
