import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Order } from './order.entity';
import type { Route } from './route.entity';

export type StopStatus = 'pending' | 'en_route' | 'arrived' | 'delivered' | 'failed';

@Entity('route_stops')
@Index(['routeId', 'sequence'], { unique: true })
export class RouteStop {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  routeId!: string;

  @ManyToOne('Route', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'routeId' })
  route?: Route;

  @Column({ type: 'uuid' })
  orderId!: string;

  @ManyToOne('Order', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order?: Order;

  /** position in the optimized sequence (1-based) */
  @Column({ type: 'smallint' })
  sequence!: number;

  /** ETA calculated during planning (minutes from start) */
  @Column({ type: 'smallint', nullable: true })
  etaMin?: number | null;

  @Column({
    type: 'enum',
    enum: ['pending', 'en_route', 'arrived', 'delivered', 'failed'],
    default: 'pending',
  })
  status!: StopStatus;
}
