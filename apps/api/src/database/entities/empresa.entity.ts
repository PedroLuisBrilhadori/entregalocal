import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Root tenant of the product: each business is an Empresa. */
@Entity('empresas')
@Index(['slug'], { unique: true })
export class Empresa {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  nome!: string;

  /** friendly identifier in the dashboard URL */
  @Column({ type: 'varchar', length: 60 })
  slug!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  cnpj?: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  telefone?: string;

  // Float for now; migrates to PostGIS geography when spatial queries are needed
  @Column({ type: 'double precision', nullable: true })
  lat?: number;

  @Column({ type: 'double precision', nullable: true })
  lon?: number;

  @Column({ type: 'boolean', default: true })
  ativo!: boolean;

  /**
   * Account mode (2026-11-21): 'loja' = merchant with in-house delivery;
   * 'motorista' = driver who delivers for marketplaces and uses the tool for self
   * (photo capture, own batch route). Same APIs, distinct layouts.
   */
  @Column({ type: 'enum', enum: ['loja', 'motorista'], default: 'loja' })
  modo!: 'loja' | 'motorista';

  /** active plan — trial (free) · daily/weekly (driver) · monthly (merchant) */
  @Column({ type: 'enum', enum: ['teste', 'diario', 'semanal', 'mensal'], default: 'teste' })
  planoTipo!: 'teste' | 'diario' | 'semanal' | 'mensal';

  /** when the plan expires (null = trial without pilot deadline) */
  @Column({ type: 'timestamptz', nullable: true })
  planoValidoAte?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;
}
