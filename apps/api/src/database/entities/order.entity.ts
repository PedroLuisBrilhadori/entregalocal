import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Company } from './company.entity';

export type OrderStatus =
  | 'created'
  | 'assigned'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'failed';

@Entity('orders')
@Index(['companyId', 'status'])
@Index(['companyId', 'createdAt'])
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  companyId!: string;

  @ManyToOne('Company', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'companyId' })
  company?: Company;

  @Column({ type: 'varchar', length: 120 })
  customerName!: string;

  @Column({ type: 'varchar', length: 20 })
  customerPhone!: string;

  @Column({ type: 'varchar', length: 200 })
  addressText!: string;

  @Column({ type: 'double precision', nullable: true })
  lat?: number | null;

  @Column({ type: 'double precision', nullable: true })
  lon?: number | null;

  /** common in small towns: delivery person collects payment on delivery */
  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true })
  amountToCollect?: string | null;

  @Column({ type: 'text', nullable: true })
  notes?: string | null;

  @Column({
    type: 'enum',
    enum: ['created', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed'],
    default: 'created',
  })
  status!: OrderStatus;

  @Column({ type: 'uuid', nullable: true })
  routeId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  courierId?: string | null;

  /** delivery time window agreed with the customer */
  @Column({ type: 'timestamptz', nullable: true })
  deliverBy?: Date | null;

  /**
   * When the order is ready for PICKUP at the store (trigger of dynamic
   * dispatch — reload decision). null = ready as soon as created.
   */
  @Column({ type: 'timestamptz', nullable: true })
  readyAt?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;
}
