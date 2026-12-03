import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** Order coming from a partner system (POS/menu/ERP) — minimal fields. */
export class PedidoExternoDto {
  @IsString()
  @MaxLength(120)
  clienteNome!: string;

  @IsString()
  @MaxLength(20)
  clienteTelefone!: string;

  /** free-form address; the API resolves lat/lon via geocoding when absent */
  @IsString()
  @MaxLength(200)
  enderecoTexto!: string;

  @IsOptional()
  @IsIn(['paid', 'to_pay'])
  /** paid = already paid online; to_pay = delivery driver collects upon delivery (default) */
  cobranca?: 'paid' | 'to_pay';

  /** amount to collect upon delivery (when partner reports it) */
  @IsNumber()
  @Min(0)
  @IsOptional()
  valorCobrar?: number;

  @IsOptional()
  @MaxLength(500)
  obs?: string;

  /** ID in the source system, for partner deduplication/tracking */
  @IsOptional()
  @MaxLength(64)
  referenciaExterna?: string;
}

export class CriarChaveDto {
  @IsString()
  @MaxLength(60)
  nome!: string;
}
