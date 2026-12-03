import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Dashboard user (store owner/operator). Identity comes from SSO
 * (Authentik) via OIDC — the senhaHash field became obsolete on day one
 * (local authentication was replaced by the provider; stores '(sso)').
 */
@Entity('usuarios')
@Index(['email'], { unique: true })
export class Usuario {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  empresaId!: string;

  @Column({ type: 'varchar', length: 120 })
  nome!: string;

  @Column({ type: 'varchar', length: 160 })
  email!: string;

  @Column({ type: 'varchar', length: 100 })
  senhaHash!: string;

  /** user ID in the SSO provider (Authentik) — links login to identity */
  @Column({ type: 'varchar', length: 100, nullable: true })
  providerSub?: string | null;

  @Column({ type: 'varchar', length: 20, default: 'admin' })
  papel!: string;

  @Column({ type: 'boolean', default: true })
  ativo!: boolean;

  @CreateDateColumn()
  createdAt!: Date;
}
