import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Usuário do dashboard (dono/operador da loja). Senha sempre como hash
 * bcrypt — nunca em texto. Papel para diferenciar dono x funcionário
 * (fase 2 usa permissões; hoje só 'admin').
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

  @Column({ type: 'varchar', length: 20, default: 'admin' })
  papel!: string;

  @Column({ type: 'boolean', default: true })
  ativo!: boolean;

  @CreateDateColumn()
  createdAt!: Date;
}
