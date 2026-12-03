import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Entregador } from './entregador.entity';

/**
 * Route point collected by the delivery app — ALWAYS arrives in a batch
 * (2–5 min or event), never streaming. See docs/concepcao.md §5.
 */
@Entity('telemetria_pontos')
@Index(['entregadorId', 'capturadoEm'])
export class TelemetriaPonto {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  entregadorId!: string;

  @ManyToOne('Entregador', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'entregadorId' })
  entregador?: Entregador;

  @Column({ type: 'uuid', nullable: true })
  rotaId?: string | null;

  @Column({ type: 'double precision' })
  lat!: number;

  @Column({ type: 'double precision' })
  lon!: number;

  @Column({ type: 'real', nullable: true })
  velocidadeKmh?: number | null;

  /** feeds the "battery consumed per shift" report (sales argument) */
  @Column({ type: 'real', nullable: true })
  nivelBateria?: number | null;

  @Column({ type: 'real', nullable: true })
  precisaoM?: number | null;

  /** tracking state at the moment of capture (stopped/moving/live/background) */
  @Column({ type: 'varchar', length: 16, nullable: true })
  estado?: string | null;

  /** when the point was captured on the device (delivery person's local clock) */
  @Column({ type: 'timestamptz' })
  capturadoEm!: Date;

  /** when the server received the batch */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  recebidoEm!: Date;
}
