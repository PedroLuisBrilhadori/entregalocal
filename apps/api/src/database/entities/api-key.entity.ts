import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Company API key — for POS systems, digital menus, and business ERPs
 * to submit orders (docs/architecture-concept.md §4-integrations).
 * We store only the SHA-256; the full key is displayed ONCE on creation.
 */
@Entity('api_keys')
@Index(['keyHash'], { unique: true })
export class ApiKey {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  companyId!: string;

  /** first characters to identify the key in the UI (e.g. el_ab12cd…) */
  @Column({ type: 'varchar', length: 12 })
  prefix!: string;

  @Column({ type: 'varchar', length: 64 })
  keyHash!: string;

  @Column({ type: 'varchar', length: 60 })
  name!: string;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  lastUsedAt?: Date | null;

  /** route API call count (usage billing, phase 2) */
  @Column({ type: 'bigint', default: 0 })
  totalUses!: string; // pg bigint returns as string

  @CreateDateColumn()
  createdAt!: Date;
}
