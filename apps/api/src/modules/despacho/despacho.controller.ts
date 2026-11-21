import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { DespachoService } from './despacho.service';
import { AvaliarRecargaDto } from './dtos/avaliar-recarga.dto';

@Controller('despacho')
export class DespachoController {
  constructor(private readonly service: DespachoService) {}

  /**
   * Pedido pronto na matriz → recomendação de despacho: desviar quem está em
   * rota (cenário B), esperar retorno natural (A) ou enviar um disponível.
   */
  @Post('avaliar-recarga')
  @HttpCode(200)
  avaliar(@Body() dto: AvaliarRecargaDto) {
    return this.service.avaliarRecarga(dto.empresaId, dto.novoPedidoId);
  }
}
