import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Chave de API por empresa — para PDVs, cardápios digitais e ERPs dos
 * comércios enviarem pedidos (docs/concepcao.md §4-integrações).
 * Guardamos só o SHA-256; a chave completa é exibida UMA vez na criação.
 */
@Entity('api_keys')
@Index(['chaveHash'], { unique: true })
export class ApiKey {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  empresaId!: string;

  /** primeiros caracteres p/ identificar a chave na UI (ex.: el_ab12cd…) */
  @Column({ type: 'varchar', length: 12 })
  prefixo!: string;

  @Column({ type: 'varchar', length: 64 })
  chaveHash!: string;

  @Column({ type: 'varchar', length: 60 })
  nome!: string;

  @Column({ type: 'boolean', default: true })
  ativo!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  ultimoUsoEm?: Date | null;

  /** contagem de chamadas da API de rotas (faturamento por uso, fase 2) */
  @Column({ type: 'bigint', default: 0 })
  usosTotal!: string; // bigint do pg volta como string

  @CreateDateColumn()
  createdAt!: Date;
}
