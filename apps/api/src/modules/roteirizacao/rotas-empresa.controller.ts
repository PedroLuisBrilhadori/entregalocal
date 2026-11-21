import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ListarRotasQueryDto } from './dtos/listar-rotas.dto';
import { RoteirizacaoService } from './roteirizacao.service';

/** listagem de rotas p/ o dashboard (endpoint vive no módulo de roteirização) */
@Controller('empresas/:empresaId/rotas')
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
