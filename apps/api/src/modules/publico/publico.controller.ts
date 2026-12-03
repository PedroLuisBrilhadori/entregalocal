import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { PublicoService } from './publico.service';

/**
 * End-customer public tracking — "where is my order" without
 * login and without app (design §2), opened via a link the merchant sends
 * via WhatsApp.
 *
 * SECURITY DECISION (recorded here): this endpoint has NO authentication.
 * The order's UUID v4 (122 random bits) IS the secret — the link works
 * as a "capability URL" (same model as Drive sharing link):
 * whoever has the link sees the tracking, and in exchange the response exposes the minimum
 * per LGPD (first name, status, timestamps, ETA and — conditionally — the
 * driver's position; never phone/address/amount/driver name).
 * Malformed ID → 400 (ParseUUIDPipe); valid non-existent ID → 404.
 * No rate-limiting for now (phase 2, along with live mode).
 */
@Controller('publico')
export class PublicoController {
  constructor(private readonly service: PublicoService) {}

  @Get('pedidos/:pedidoId/acompanhar')
  acompanhar(@Param('pedidoId', ParseUUIDPipe) pedidoId: string) {
    return this.service.acompanhar(pedidoId);
  }
}
