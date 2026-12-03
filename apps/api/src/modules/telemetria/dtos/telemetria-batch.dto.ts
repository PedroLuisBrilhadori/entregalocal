import {
  ArrayMaxSize,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Telemetry batch — SOLE point ingestion format from the app
 * (never single-point requests). See docs/concepcao.md §5.
 */
export class PontoTelemetriaDto {
  @IsLatitude()
  lat!: number;

  @IsLongitude()
  lon!: number;

  @IsNumber()
  @Min(0)
  @Max(300)
  @IsOptional()
  velocidadeKmh?: number | null;

  /** 0–1 (battery report per journey) */
  @IsNumber()
  @Min(0)
  @Max(1)
  @IsOptional()
  nivelBateria?: number | null;

  @IsNumber()
  @Min(0)
  @IsOptional()
  precisaoM?: number | null;

  @IsString()
  @MaxLength(16)
  @IsOptional()
  estado?: string | null;

  /** device epoch ms */
  @IsNumber()
  @Min(0)
  capturadoEm!: number;
}

export class TelemetriaBatchDto {
  @IsUUID()
  entregadorId!: string;

  @IsUUID()
  @IsOptional()
  rotaId?: string | null;

  @ValidateNested({ each: true })
  @Type(() => PontoTelemetriaDto)
  @ArrayMaxSize(500)
  pontos!: PontoTelemetriaDto[];
}
