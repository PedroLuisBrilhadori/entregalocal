import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type CompanyMode = 'store' | 'driver';
export type PlanType = 'trial' | 'daily' | 'weekly' | 'monthly';

/** Root tenant of the product: each business is a Company. */
@Entity('companies')
@Index(['slug'], { unique: true })
export class Company {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  /** friendly identifier in the dashboard URL */
  @Column({ type: 'varchar', length: 60 })
  slug!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  taxId?: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone?: string;

  // Float for now; migrates to PostGIS geography when spatial queries are needed
  @Column({ type: 'double precision', nullable: true })
  lat?: number;

  @Column({ type: 'double precision', nullable: true })
  lon?: number;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  /**
   * Account mode (2026-11-21): 'store' = merchant with in-house delivery;
   * 'driver' = driver who delivers for marketplaces and uses the tool for self
   * (photo capture, own batch route). Same APIs, distinct layouts.
   */
  @Column({ type: 'enum', enum: ['store', 'driver'], default: 'store' })
  mode!: CompanyMode;

  /** active plan — trial (free) · daily/weekly (driver) · monthly (merchant) */
  @Column({
    type: 'enum',
    enum: ['trial', 'daily', 'weekly', 'monthly'],
    default: 'trial',
  })
  planType!: PlanType;

  /** when the plan expires (null = trial without pilot deadline) */
  @Column({ type: 'timestamptz', nullable: true })
  planValidUntil?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;
}
