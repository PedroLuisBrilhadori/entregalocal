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
@Entity('tempo_arestas')
@Index(['arestaId', 'faixaHoraria'], { unique: true })
export class TempoAresta {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** OSM way id (or origin->destination hash) */
  @Column({ type: 'varchar', length: 64 })
  arestaId!: string;

  /** time slot (e.g. "11:30-13:00") or day-of-week+slot */
  @Column({ type: 'varchar', length: 24 })
  faixaHoraria!: string;

  /** moving median in seconds */
  @Column({ type: 'integer' })
  tempoMedioS!: number;

  @Column({ type: 'integer', default: 0 })
  amostras!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  atualizadoEm!: Date;
}
