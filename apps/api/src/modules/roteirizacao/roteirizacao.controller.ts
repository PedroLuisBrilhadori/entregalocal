import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PosseEmpresaGuard, type RequisicaoComToken } from '../auth/posse-empresa.guard';
import { RoteirizacaoService } from './roteirizacao.service';
import { PlanejarRotaDto } from './dtos/planejar-rota.dto';
import { PlanejarLoteDto } from './dtos/planejar-lote.dto';

@Controller('rotas')
export class RoteirizacaoController {
  constructor(private readonly service: RoteirizacaoService) {}

  /** monta a rota do dia (sequência otimizada + ETAs) */
  @Post('planejar')
  @HttpCode(201)
  planejar(@Body() dto: PlanejarRotaDto) {
    return this.service.planejar({
      empresaId: dto.empresaId,
      entregadorId: dto.entregadorId,
      pedidoIds: dto.pedidoIds,
      origem: { lat: dto.origemLat, lon: dto.origemLon },
      estrategia: dto.estrategia,
    });
  }

  /** lote multi-entregador: N pedidos → K entregadores (sweep + 2-opt) */
  @Post('planejar-lote')
  @HttpCode(201)
  planejarLote(@Body() dto: PlanejarLoteDto) {
    return this.service.planejarLote({
      empresaId: dto.empresaId,
      entregadorIds: dto.entregadorIds,
      pedidoIds: dto.pedidoIds,
      origem: { lat: dto.origemLat, lon: dto.origemLon },
      estrategia: dto.estrategia,
    });
  }

  /** exclui a rota — pedidos das paradas voltam p/ 'criado' (reposição) */
  @Delete(':id')
  @UseGuards(PosseEmpresaGuard)
  excluir(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequisicaoComToken,
  ) {
    return this.service.excluir(id, {
      empresaPermitida: req.tokenEmpresaId,
    });
  }
}
