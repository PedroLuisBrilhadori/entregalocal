import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Order } from './order.entity';

export type DeliveryEventType =
  | 'created'
  | 'assigned'
  | 'picked_up'
  | 'in_transit'
  | 'arrived' // detected by geofence
  | 'delivered'
  | 'failed';

/** Lifecycle audit trail (and proofs later). */
@Entity('delivery_events')
@Index(['orderId', 'occurredAt'])
export class DeliveryEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  orderId!: string;

  @ManyToOne('Order', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order?: Order;

  @Column({
    type: 'enum',
    enum: [
      'created',
      'assigned',
      'picked_up',
      'in_transit',
      'arrived',
      'delivered',
      'failed',
    ],
  })
  type!: DeliveryEventType;

  @Column({ type: 'timestamptz' })
  occurredAt!: Date;

  @Column({ type: 'double precision', nullable: true })
  lat?: number | null;

  @Column({ type: 'double precision', nullable: true })
  lon?: number | null;

  /** free payload (failure reason, photo id, etc.) */
  @Column({ type: 'jsonb', nullable: true })
  payload?: Record<string, unknown> | null;
}
