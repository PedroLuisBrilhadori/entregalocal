import { IsUUID } from 'class-validator';

export class AvaliarRecargaDto {
  @IsUUID()
  empresaId!: string;

  /** pedido que ficou pronto na matriz e quer um motoboy */
  @IsUUID()
  novoPedidoId!: string;
}
