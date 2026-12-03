import { Type } from 'class-transformer';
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

/**
 * Telemetry batch — SOLE point ingestion format from the app
 * (never single-point requests). See docs/architecture-concept.md §5.
 */
export class TelemetryPointDto {
  @IsLatitude()
  lat!: number;

  @IsLongitude()
  lon!: number;

  @IsNumber()
  @Min(0)
  @Max(300)
  @IsOptional()
  speedKmh?: number | null;

  /** 0–1 (battery report per shift) */
  @IsNumber()
  @Min(0)
  @Max(1)
  @IsOptional()
  batteryLevel?: number | null;

  @IsNumber()
  @Min(0)
  @IsOptional()
  accuracyM?: number | null;

  @IsString()
  @MaxLength(16)
  @IsOptional()
  state?: string | null;

  /** device epoch ms */
  @IsNumber()
  @Min(0)
  capturedAt!: number;
}

export class TelemetryBatchDto {
  @IsUUID()
  courierId!: string;

  @IsUUID()
  @IsOptional()
  routeId?: string | null;

  @ValidateNested({ each: true })
  @Type(() => TelemetryPointDto)
  @ArrayMaxSize(500)
  points!: TelemetryPointDto[];
}
