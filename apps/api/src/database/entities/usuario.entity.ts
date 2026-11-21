import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Usuário do dashboard (dono/operador da loja). Identidade vem do SSO
 * (Authentik) via OIDC — o campo senhaHash ficou obsoleto no primeiro
 * dia (autenticação local foi substituída pelo provedor; guardado '(sso)').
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

  /** id do usuário no provedor SSO (Authentik) — liga o login à identidade */
  @Column({ type: 'varchar', length: 100, nullable: true })
  providerSub?: string | null;

  @Column({ type: 'varchar', length: 20, default: 'admin' })
  papel!: string;

  @Column({ type: 'boolean', default: true })
  ativo!: boolean;

  @CreateDateColumn()
  createdAt!: Date;
}
