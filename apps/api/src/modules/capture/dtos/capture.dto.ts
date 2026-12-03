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

export class PhotoDto {
  /** PNG/JPG in base64 (max 8 MB) — not persisted (LGPD) */
  @IsString()
  imageBase64!: string;
}

export class DraftDto {
  @IsOptional()
  @MaxLength(120)
  name?: string | null;

  @IsString()
  @MaxLength(200)
  address!: string;

  @IsOptional()
  @MaxLength(20)
  phone?: string | null;

  @IsOptional()
  @IsLatitude()
  lat?: number | null;

  @IsOptional()
  @IsLongitude()
  lon?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  amountToCollect?: number | null;
}

export class ConfirmCaptureDto {
  @IsUUID()
  companyId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => DraftDto)
  drafts!: DraftDto[];

  /** plan the route upon confirmation (driver mode: 1 click from batch to route) */
  @IsBoolean()
  @IsOptional()
  plan?: boolean;

  @IsUUID()
  @IsOptional()
  courierId?: string;

  @IsIn(['heuristic', 'optimal'])
  @IsOptional()
  strategy?: 'heuristic' | 'optimal';
}

export interface DraftWithCoords {
  name: string | null;
  address: string;
  raw: string;
  lat: number | null;
  lon: number | null;
}
