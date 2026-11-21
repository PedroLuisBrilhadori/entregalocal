import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Tenant raiz do produto: cada comércio é uma Empresa. */
@Entity('empresas')
@Index(['slug'], { unique: true })
export class Empresa {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  nome!: string;

  /** identificador amigável na URL do dashboard */
  @Column({ type: 'varchar', length: 60 })
  slug!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  cnpj?: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  telefone?: string;

  // Float por ora; migra para PostGIS geography quando houver consulta espacial
  @Column({ type: 'double precision', nullable: true })
  lat?: number;

  @Column({ type: 'double precision', nullable: true })
  lon?: number;

  @Column({ type: 'boolean', default: true })
  ativo!: boolean;

  @CreateDateColumn()
  createdAt!: Date;
}
