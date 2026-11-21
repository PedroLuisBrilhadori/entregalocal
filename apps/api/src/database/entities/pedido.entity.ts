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

  /** comum no interior: motoboy cobra na entrega */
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

  /** janela de entrega combinada com o cliente */
  @Column({ type: 'timestamptz', nullable: true })
  entregarAte?: Date | null;

  /**
   * Quando o pedido fica pronto para RETIRADA na matriz (gatilho do despacho
   * dinâmico — decisão de recarga). null = pronto assim que criado.
   */
  @Column({ type: 'timestamptz', nullable: true })
  prontoEm?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;
}
