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

  /** builds today's route (optimized sequence + ETAs) */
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

  /** multi-driver batch: N orders → K drivers (sweep + 2-opt) */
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

  /** deletes route — stop orders return to 'created' (replacement) */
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
