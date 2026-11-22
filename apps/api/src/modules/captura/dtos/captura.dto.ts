import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class FotoDto {
  /** PNG/JPG em base64 (máx 8 MB) — não persiste (LGPD) */
  @IsString()
  imagemBase64!: string;
}

export class RascunhoDto {
  @IsOptional()
  @MaxLength(120)
  nome?: string | null;

  @IsString()
  @MaxLength(200)
  endereco!: string;

  @IsOptional()
  @MaxLength(20)
  telefone?: string | null;

  @IsOptional()
  @IsLatitude()
  lat?: number | null;

  @IsOptional()
  @IsLongitude()
  lon?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  valorCobrar?: number | null;
}

export class CapturaConfirmarDto {
  @IsUUID()
  empresaId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => RascunhoDto)
  rascunhos!: RascunhoDto[];

  /** planejar a rota na confirmação (modo motorista: 1 clique do lote à rota) */
  @IsBoolean()
  @IsOptional()
  planejar?: boolean;

  @IsUUID()
  @IsOptional()
  entregadorId?: string;

  @IsIn(['heuristica', 'otima'])
  @IsOptional()
  estrategia?: 'heuristica' | 'otima';
}

export interface RascunhoComCoords {
  nome: string | null;
  endereco: string;
  bruto: string;
  lat: number | null;
  lon: number | null;
}
