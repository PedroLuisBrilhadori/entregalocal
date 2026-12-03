import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { DespachoService } from './despacho.service';
import { AvaliarRecargaDto } from './dtos/avaliar-recarga.dto';

@Controller('despacho')
export class DespachoController {
  constructor(private readonly service: DespachoService) {}

  /**
   * Order ready at store → dispatch recommendation: divert whoever is on
   * route (scenario B), wait for natural return (A) or send an available one.
   */
  @Post('avaliar-recarga')
  @HttpCode(200)
  avaliar(@Body() dto: AvaliarRecargaDto) {
    return this.service.avaliarRecarga(dto.empresaId, dto.novoPedidoId);
  }
}
