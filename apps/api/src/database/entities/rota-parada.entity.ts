import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Pedido } from './pedido.entity';
import type { Rota } from './rota.entity';

export type ParadaStatus = 'pendente' | 'em_rota' | 'chegou' | 'entregue' | 'falhou';

@Entity('rota_paradas')
@Index(['rotaId', 'ordem'], { unique: true })
export class RotaParada {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  rotaId!: string;

  @ManyToOne('Rota', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'rotaId' })
  rota?: Rota;

  @Column({ type: 'uuid' })
  pedidoId!: string;

  @ManyToOne('Pedido', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pedidoId' })
  pedido?: Pedido;

  /** position in the optimized sequence (1-based) */
  @Column({ type: 'smallint' })
  ordem!: number;

  /** ETA calculated during planning (minutes from start) */
  @Column({ type: 'smallint', nullable: true })
  etaMin?: number | null;

  @Column({ type: 'enum', enum: ['pendente', 'em_rota', 'chegou', 'entregue', 'falhou'], default: 'pendente' })
  status!: ParadaStatus;
}
