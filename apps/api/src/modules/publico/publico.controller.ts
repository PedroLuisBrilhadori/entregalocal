import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { PublicoService } from './publico.service';

/**
 * Acompanhamento público do cliente final — "onde está meu pedido" sem
 * login e sem app (concepção §2), aberto por um link que o comércio envia
 * por WhatsApp.
 *
 * DECISÃO DE SEGURANÇA (registrar aqui): este endpoint NÃO tem autenticação.
 * O UUID v4 do pedido (122 bits aleatórios) É o segredo — o link funciona
 * como "capability URL" (mesmo modelo de link de compartilhamento do Drive):
 * quem tem o link vê o acompanhamento, e em troca a resposta expõe o mínimo
 * por LGPD (primeiro nome, status, timestamps, ETA e — condicionalmente — a
 * posição do motoboy; nunca telefone/endereço/valor/nome do entregador).
 * Id malformado → 400 (ParseUUIDPipe); id válido inexistente → 404.
 * Sem rate-limit por enquanto (fase 2, junto com o modo ao vivo).
 */
@Controller('publico')
export class PublicoController {
  constructor(private readonly service: PublicoService) {}

  @Get('pedidos/:pedidoId/acompanhar')
  acompanhar(@Param('pedidoId', ParseUUIDPipe) pedidoId: string) {
    return this.service.acompanhar(pedidoId);
  }
}
