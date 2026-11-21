import type { PedidoStatus } from '../../../database/entities/pedido.entity';
import type { RotaStatus } from '../../../database/entities/rota.entity';

/**
 * Posição atual do motoboy — só é exposta quando o pedido está `a_caminho`,
 * o entregador consentiu com o compartilhamento e o último ponto de
 * telemetria tem menos de 5 min (regras LGPD, docs/concepcao.md §5).
 */
export class PosicaoMotoboyDto {
  lat!: number;
  lon!: number;
  em!: string;
}

/**
 * Resposta do GET /publico/pedidos/:pedidoId/acompanhar.
 *
 * Campos públicos MÍNIMOS por LGPD: nada de telefone, endereço completo,
 * valor, nome do entregador ou ids internos (rota/empresa/entregador).
 */
export class AcompanharPedidoDto {
  pedidoId!: string;
  clientePrimeiroNome!: string;
  status!: PedidoStatus;
  atualizadoEm!: string;
  rotaStatus!: RotaStatus | null;
  posicaoMotoboy!: PosicaoMotoboyDto | null;
  /** da RotaParada do pedido na rota de hoje; null se não estiver em rota */
  etaMin!: number | null;
}
