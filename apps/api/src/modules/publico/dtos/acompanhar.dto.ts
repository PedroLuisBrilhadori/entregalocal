import type { PedidoStatus } from '../../../database/entities/pedido.entity';
import type { RotaStatus } from '../../../database/entities/rota.entity';

/**
 * Current position of the motoboy — only exposed when the order is `a_caminho`,
 * the delivery driver consented to sharing, and the last telemetry point
 * is less than 5 min old (LGPD rules, docs/concepcao.md §5).
 */
export class PosicaoMotoboyDto {
  lat!: number;
  lon!: number;
  em!: string;
}

/**
 * GET /publico/pedidos/:pedidoId/acompanhar response.
 *
 * MINIMUM public fields per LGPD: no phone number, full address,
 * amount, delivery driver name, or internal IDs (route/company/driver).
 */
export class AcompanharPedidoDto {
  pedidoId!: string;
  clientePrimeiroNome!: string;
  status!: PedidoStatus;
  atualizadoEm!: string;
  rotaStatus!: RotaStatus | null;
  posicaoMotoboy!: PosicaoMotoboyDto | null;
  /** from RotaParada of the order in today's route; null if not in route */
  etaMin!: number | null;
}
