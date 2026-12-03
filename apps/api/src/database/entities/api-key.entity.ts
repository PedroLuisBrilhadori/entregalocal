import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Company API key — for POS systems, digital menus, and business ERPs
 * to submit orders (docs/concepcao.md §4-integrations).
 * We store only the SHA-256; the full key is displayed ONCE on creation.
 */
@Entity('api_keys')
@Index(['chaveHash'], { unique: true })
export class ApiKey {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  empresaId!: string;

  /** first characters to identify the key in the UI (e.g. el_ab12cd…) */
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

  /** route API call count (usage billing, phase 2) */
  @Column({ type: 'bigint', default: 0 })
  usosTotal!: string; // pg bigint returns as string

  @CreateDateColumn()
  createdAt!: Date;
}
