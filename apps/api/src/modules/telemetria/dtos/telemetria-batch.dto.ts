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
 * Batch de telemetria — ÚNICO formato de entrada de pontos do app
 * (nunca request por ponto). Ver docs/concepcao.md §5.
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

  /** 0–1 (relatório de bateria por jornada) */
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

  /** epoch ms do aparelho */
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
