import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Pedido } from './pedido.entity';

export type EventoTipo =
  | 'criado'
  | 'atribuido'
  | 'coletado'
  | 'a_caminho'
  | 'chegou' // detectado por geofence
  | 'entregue'
  | 'falhou';

/** Trilha de auditoria do ciclo de vida (e comprovantes depois). */
@Entity('evento_entregas')
@Index(['pedidoId', 'em'])
export class EventoEntrega {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  pedidoId!: string;

  @ManyToOne('Pedido', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pedidoId' })
  pedido?: Pedido;

  @Column({ type: 'enum', enum: ['criado', 'atribuido', 'coletado', 'a_caminho', 'chegou', 'entregue', 'falhou'] })
  tipo!: EventoTipo;

  @Column({ type: 'timestamptz' })
  em!: Date;

  @Column({ type: 'double precision', nullable: true })
  lat?: number | null;

  @Column({ type: 'double precision', nullable: true })
  lon?: number | null;

  /** payload livre (motivo de falha, id de foto, …) */
  @Column({ type: 'jsonb', nullable: true })
  payload?: Record<string, unknown> | null;
}
