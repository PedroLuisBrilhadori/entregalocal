import {
  IsBoolean,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type { Empresa } from '../../../database/entities/empresa.entity';

export class EmpresaDto {
  id!: string;
  nome!: string;
  slug!: string;
  cnpj?: string | null;
  telefone?: string | null;
  lat?: number | null;
  lon?: number | null;
  ativo!: boolean;
  createdAt!: string;
}

export function toEmpresaDto(e: Empresa): EmpresaDto {
  return {
    id: e.id,
    nome: e.nome,
    slug: e.slug,
    cnpj: e.cnpj ?? null,
    telefone: e.telefone ?? null,
    lat: e.lat ?? null,
    lon: e.lon ?? null,
    ativo: e.ativo,
    createdAt: e.createdAt.toISOString(),
  };
}

export class CriarEmpresaDto {
  @IsString()
  @MaxLength(120)
  nome!: string;

  @IsString()
  @MaxLength(60)
  slug!: string;

  /** explicit id only for seed/demo; normal flow leaves it empty */
  @IsUUID()
  @IsOptional()
  id?: string;

  @IsString()
  @IsOptional()
  cnpj?: string;

  @IsString()
  @IsOptional()
  telefone?: string;

  @IsLatitude()
  @IsOptional()
  lat?: number;

  @IsLongitude()
  @IsOptional()
  lon?: number;

  @IsBoolean()
  @IsOptional()
  ativo?: boolean;
}
