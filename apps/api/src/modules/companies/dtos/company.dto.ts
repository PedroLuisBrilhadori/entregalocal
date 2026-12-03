import {
  IsBoolean,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type { Company } from '../../../database/entities/company.entity';

export class CompanyDto {
  id!: string;
  name!: string;
  slug!: string;
  taxId?: string | null;
  phone?: string | null;
  lat?: number | null;
  lon?: number | null;
  active!: boolean;
  createdAt!: string;
}

export function toCompanyDto(c: Company): CompanyDto {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    taxId: c.taxId ?? null,
    phone: c.phone ?? null,
    lat: c.lat ?? null,
    lon: c.lon ?? null,
    active: c.active,
    createdAt: c.createdAt.toISOString(),
  };
}

export class CreateCompanyDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(60)
  slug!: string;

  /** explicit id only for seed/demo; normal flow leaves it empty */
  @IsUUID()
  @IsOptional()
  id?: string;

  @IsString()
  @IsOptional()
  taxId?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsLatitude()
  @IsOptional()
  lat?: number;

  @IsLongitude()
  @IsOptional()
  lon?: number;

  @IsBoolean()
  @IsOptional()
  active?: boolean;
}
