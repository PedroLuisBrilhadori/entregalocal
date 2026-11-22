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

  /**
   * Modo da conta (2026-11-21): 'loja' = comerciante com motoboys próprios;
   * 'motorista' = quem entrega para marketplaces e usa a ferramenta pra si
   * (captura por foto, rota do próprio lote). Mesmas APIs, layouts distintos.
   */
  @Column({ type: 'enum', enum: ['loja', 'motorista'], default: 'loja' })
  modo!: 'loja' | 'motorista';

  /** plano ativo — teste (grátis) · diário/semanal (motorista) · mensal (loja) */
  @Column({ type: 'enum', enum: ['teste', 'diario', 'semanal', 'mensal'], default: 'teste' })
  planoTipo!: 'teste' | 'diario' | 'semanal' | 'mensal';

  /** quando o plano vence (null = teste sem prazo do piloto) */
  @Column({ type: 'timestamptz', nullable: true })
  planoValidoAte?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;
}
