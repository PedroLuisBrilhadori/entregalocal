import { IsUUID } from 'class-validator';

export class AvaliarRecargaDto {
  @IsUUID()
  empresaId!: string;

  /** order that became ready at the store and wants a delivery person */
  @IsUUID()
  novoPedidoId!: string;
}
