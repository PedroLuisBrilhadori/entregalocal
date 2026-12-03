import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Empresa } from './empresa.entity';
import type { Entregador } from './entregador.entity';
import type { RotaParada } from './rota-parada.entity';

export type RotaStatus = 'planejada' | 'em_andamento' | 'concluida';

/** A delivery person's "daily backpack": stops in optimized sequence. */
@Entity('rotas')
@Index(['empresaId', 'data'])
export class Rota {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  empresaId!: string;

  @ManyToOne('Empresa', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'empresaId' })
  empresa?: Empresa;

  @Column({ type: 'uuid' })
  entregadorId!: string;

  @ManyToOne('Entregador', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'entregadorId' })
  entregador?: Entregador;

  /** route day (local date, no time) */
  @Column({ type: 'date' })
  data!: string;

  @Column({ type: 'enum', enum: ['planejada', 'em_andamento', 'concluida'], default: 'planejada' })
  status!: RotaStatus;

  /**
   * Time of the last stop back to the store (rule: delivery person always
   * returns). Recorded during planning so the dashboard doesn't need to
   * recompute the OSRM matrix on listing.
   */
  @Column({ type: 'smallint', nullable: true })
  retornoMin?: number | null;

  @OneToMany('RotaParada', 'rota')
  paradas?: RotaParada[];

  @CreateDateColumn()
  createdAt!: Date;
}
