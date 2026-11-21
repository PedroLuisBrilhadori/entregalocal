import {
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import type { Pedido, PedidoStatus } from '../../../database/entities/pedido.entity';

export class PedidoDto {
  id!: string;
  empresaId!: string;
  clienteNome!: string;
  clienteTelefone!: string;
  enderecoTexto!: string;
  lat!: number | null;
  lon!: number | null;
  valorCobrar!: number | null;
  obs!: string | null;
  status!: PedidoStatus;
  rotaId!: string | null;
  entregadorId!: string | null;
  createdAt!: string;
}

export function toPedidoDto(p: Pedido): PedidoDto {
  return {
    id: p.id,
    empresaId: p.empresaId,
    clienteNome: p.clienteNome,
    clienteTelefone: p.clienteTelefone,
    enderecoTexto: p.enderecoTexto,
    lat: p.lat ?? null,
    lon: p.lon ?? null,
    valorCobrar: p.valorCobrar != null ? Number(p.valorCobrar) : null,
    obs: p.obs ?? null,
    status: p.status,
    rotaId: p.rotaId ?? null,
    entregadorId: p.entregadorId ?? null,
    createdAt: p.createdAt.toISOString(),
  };
}

export class CriarPedidoDto {
  @IsString()
  @MaxLength(120)
  clienteNome!: string;

  @IsString()
  @MaxLength(20)
  clienteTelefone!: string;

  @IsString()
  @MaxLength(200)
  enderecoTexto!: string;

  @IsLatitude()
  @IsOptional()
  lat?: number;

  @IsLongitude()
  @IsOptional()
  lon?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  valorCobrar?: number;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  obs?: string;
}

export class AtualizarStatusPedidoDto {
  @IsUUID()
  @IsOptional()
  entregadorId?: string | null;

  @IsNumber()
  @Min(0)
  @IsOptional()
  lat?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  lon?: number;

  /** motivo quando status = falhou */
  @IsString()
  @IsOptional()
  @MaxLength(200)
  motivo?: string;
}
