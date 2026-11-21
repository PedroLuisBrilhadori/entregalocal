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

  /** posição na sequência otimizada (1-based) */
  @Column({ type: 'smallint' })
  ordem!: number;

  /** ETA calculada no planejamento (minutos a partir do início) */
  @Column({ type: 'smallint', nullable: true })
  etaMin?: number | null;

  @Column({ type: 'enum', enum: ['pendente', 'em_rota', 'chegou', 'entregue', 'falhou'], default: 'pendente' })
  status!: ParadaStatus;
}
