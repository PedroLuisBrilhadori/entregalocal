import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { RoteirizacaoService } from './roteirizacao.service';
import { PlanejarRotaDto } from './dtos/planejar-rota.dto';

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
    });
  }
}
