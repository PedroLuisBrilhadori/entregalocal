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
import type { Company } from './company.entity';
import type { Courier } from './courier.entity';
import type { RouteStop } from './route-stop.entity';

export type RouteStatus = 'planned' | 'in_progress' | 'completed';

/** A courier's "daily backpack": stops in optimized sequence. */
@Entity('routes')
@Index(['companyId', 'date'])
export class Route {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  companyId!: string;

  @ManyToOne('Company', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'companyId' })
  company?: Company;

  @Column({ type: 'uuid' })
  courierId!: string;

  @ManyToOne('Courier', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'courierId' })
  courier?: Courier;

  /** route day (local date, no time) */
  @Column({ type: 'date' })
  date!: string;

  @Column({
    type: 'enum',
    enum: ['planned', 'in_progress', 'completed'],
    default: 'planned',
  })
  status!: RouteStatus;

  /**
   * Time of the last stop back to the store (rule: courier always
   * returns). Recorded during planning so the dashboard doesn't need to
   * recompute the OSRM matrix on listing.
   */
  @Column({ type: 'smallint', nullable: true })
  returnMin?: number | null;

  @OneToMany('RouteStop', 'route')
  stops?: RouteStop[];

  @CreateDateColumn()
  createdAt!: Date;
}
