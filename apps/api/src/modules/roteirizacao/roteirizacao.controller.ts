import { Body, Controller, Delete, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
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
  excluir(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.excluir(id);
  }
}
