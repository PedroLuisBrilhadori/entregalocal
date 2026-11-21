import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type {
  Entregador,
  EntregadorStatus,
  EntregadorVeiculo,
} from '../../../database/entities/entregador.entity';

export class EntregadorDto {
  id!: string;
  empresaId!: string;
  nome!: string;
  telefone!: string;
  veiculo!: EntregadorVeiculo;
  status!: EntregadorStatus;
  consentimentoLocalizacao!: boolean;
}

export function toEntregadorDto(e: Entregador): EntregadorDto {
  return {
    id: e.id,
    empresaId: e.empresaId,
    nome: e.nome,
    telefone: e.telefone,
    veiculo: e.veiculo,
    status: e.status,
    consentimentoLocalizacao: e.consentimentoLocalizacao,
  };
}

export class CriarEntregadorDto {
  @IsString()
  @MaxLength(120)
  nome!: string;

  @IsString()
  @MaxLength(20)
  telefone!: string;

  @IsIn(['moto', 'bicicleta', 'carro'])
  @IsOptional()
  veiculo?: EntregadorVeiculo;
}

export class ConsentimentoDto {
  /** true registra consentimento com timestamp; false revoga */
  @IsIn([true, false])
  consentir!: boolean;
}

export class AtualizarStatusEntregadorDto {
  @IsIn(['offline', 'disponivel', 'em_rota'])
  status!: EntregadorStatus;
}

export class IdOpcionalDto {
  @IsUUID()
  @IsOptional()
  id?: string;
}
