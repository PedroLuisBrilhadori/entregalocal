import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Courier } from './courier.entity';

/**
 * Route point collected by the courier app — ALWAYS arrives in a batch
 * (2–5 min or event), never streaming. See docs/architecture-concept.md §5.
 */
@Entity('telemetry_points')
@Index(['courierId', 'capturedAt'])
export class TelemetryPoint {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  courierId!: string;

  @ManyToOne('Courier', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'courierId' })
  courier?: Courier;

  @Column({ type: 'uuid', nullable: true })
  routeId?: string | null;

  @Column({ type: 'double precision' })
  lat!: number;

  @Column({ type: 'double precision' })
  lon!: number;

  @Column({ type: 'real', nullable: true })
  speedKmh?: number | null;

  /** feeds the "battery consumed per shift" report (sales argument) */
  @Column({ type: 'real', nullable: true })
  batteryLevel?: number | null;

  @Column({ type: 'real', nullable: true })
  accuracyM?: number | null;

  /** tracking state at the moment of capture (stopped/moving/live/background) */
  @Column({ type: 'varchar', length: 16, nullable: true })
  state?: string | null;

  /** when the point was captured on the device (courier's local clock) */
  @Column({ type: 'timestamptz' })
  capturedAt!: Date;

  /** when the server received the batch */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  receivedAt!: Date;
}
