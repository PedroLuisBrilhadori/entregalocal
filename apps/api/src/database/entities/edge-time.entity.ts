import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * "Learns from usage": real time observed per edge × time slot,
 * recalibrating OSRM weights. GLOBAL (not per company) — city traffic
 * benefits all companies (network effect). Phase 2.
 */
@Entity('edge_times')
@Index(['edgeId', 'timeSlot'], { unique: true })
export class EdgeTime {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** OSM way id (or origin->destination hash) */
  @Column({ type: 'varchar', length: 64 })
  edgeId!: string;

  /** time slot (e.g. "11:30-13:00") or day-of-week+slot */
  @Column({ type: 'varchar', length: 24 })
  timeSlot!: string;

  /** moving median in seconds */
  @Column({ type: 'integer' })
  avgTimeS!: number;

  @Column({ type: 'integer', default: 0 })
  samples!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
