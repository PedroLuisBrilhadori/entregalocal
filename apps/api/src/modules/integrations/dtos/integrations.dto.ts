import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/** Order coming from a partner system (POS/menu/ERP) — minimal fields. */
export class ExternalOrderDto {
  @IsString()
  @MaxLength(120)
  customerName!: string;

  @IsString()
  @MaxLength(20)
  customerPhone!: string;

  /** free-form address; the API resolves lat/lon via geocoding when absent */
  @IsString()
  @MaxLength(200)
  addressText!: string;

  @IsOptional()
  @IsIn(['paid', 'to_pay'])
  /** paid = already paid online; to_pay = courier collects upon delivery (default) */
  paymentStatus?: 'paid' | 'to_pay';

  /** amount to collect upon delivery (when partner reports it) */
  @IsNumber()
  @Min(0)
  @IsOptional()
  amountToCollect?: number;

  @IsOptional()
  @MaxLength(500)
  notes?: string;

  /** ID in the source system, for partner deduplication/tracking */
  @IsOptional()
  @MaxLength(64)
  externalRef?: string;
}

export class CreateApiKeyDto {
  @IsString()
  @MaxLength(60)
  name!: string;
}
