import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Dashboard user (store owner/operator). Identity comes from SSO
 * (Authentik) via OIDC — the passwordHash field became obsolete on day one
 * (local authentication was replaced by the provider; stores '(sso)').
 */
@Entity('users')
@Index(['email'], { unique: true })
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  companyId!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 160 })
  email!: string;

  @Column({ type: 'varchar', length: 100 })
  passwordHash!: string;

  /** user ID in the SSO provider (Authentik) — links login to identity */
  @Column({ type: 'varchar', length: 100, nullable: true })
  providerSub?: string | null;

  @Column({ type: 'varchar', length: 20, default: 'admin' })
  role!: string;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  @CreateDateColumn()
  createdAt!: Date;
}
