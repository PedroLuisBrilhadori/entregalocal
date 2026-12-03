import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Empresa } from './empresa.entity';

export type PedidoStatus =
  | 'criado'
  | 'atribuido'
  | 'coletado'
  | 'a_caminho'
  | 'entregue'
  | 'falhou';

@Entity('pedidos')
@Index(['empresaId', 'status'])
@Index(['empresaId', 'createdAt'])
export class Pedido {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  empresaId!: string;

  @ManyToOne('Empresa', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'empresaId' })
  empresa?: Empresa;

  @Column({ type: 'varchar', length: 120 })
  clienteNome!: string;

  @Column({ type: 'varchar', length: 20 })
  clienteTelefone!: string;

  @Column({ type: 'varchar', length: 200 })
  enderecoTexto!: string;

  @Column({ type: 'double precision', nullable: true })
  lat?: number | null;

  @Column({ type: 'double precision', nullable: true })
  lon?: number | null;

  /** common in small towns: delivery person collects payment on delivery */
  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true })
  valorCobrar?: string | null;

  @Column({ type: 'text', nullable: true })
  obs?: string | null;

  @Column({ type: 'enum', enum: ['criado', 'atribuido', 'coletado', 'a_caminho', 'entregue', 'falhou'], default: 'criado' })
  status!: PedidoStatus;

  @Column({ type: 'uuid', nullable: true })
  rotaId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  entregadorId?: string | null;

  /** delivery time window agreed with the customer */
  @Column({ type: 'timestamptz', nullable: true })
  entregarAte?: Date | null;

  /**
   * When the order is ready for PICKUP at the store (trigger of dynamic
   * dispatch — reload decision). null = ready as soon as created.
   */
  @Column({ type: 'timestamptz', nullable: true })
  prontoEm?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;
}
