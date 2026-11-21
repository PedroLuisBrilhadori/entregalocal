import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** Pedido vindo de sistema parceiro (PDV/cardápio/ERP) — campos mínimos. */
export class PedidoExternoDto {
  @IsString()
  @MaxLength(120)
  clienteNome!: string;

  @IsString()
  @MaxLength(20)
  clienteTelefone!: string;

  /** endereço livre; a API resolve lat/lon via geocoding quando ausente */
  @IsString()
  @MaxLength(200)
  enderecoTexto!: string;

  @IsOptional()
  @IsIn(['paid', 'to_pay'])
  /** paid = já pago online; to_pay = motoboy cobra na entrega (default) */
  cobranca?: 'paid' | 'to_pay';

  /** valor a cobrar na entrega (quando o parceiro o informa) */
  @IsNumber()
  @Min(0)
  @IsOptional()
  valorCobrar?: number;

  @IsOptional()
  @MaxLength(500)
  obs?: string;

  /** id no sistema de origem, p/ dedupe/rastreio do parceiro */
  @IsOptional()
  @MaxLength(64)
  referenciaExterna?: string;
}

export class CriarChaveDto {
  @IsString()
  @MaxLength(60)
  nome!: string;
}
