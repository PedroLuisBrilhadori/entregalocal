import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type CourierVehicle = 'motorcycle' | 'bicycle' | 'car';
export type CourierStatus = 'offline' | 'available' | 'on_route';

@Entity('couriers')
@Index(['companyId'])
export class Courier {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  companyId!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 20 })
  phone!: string;

  @Column({
    type: 'enum',
    enum: ['motorcycle', 'bicycle', 'car'],
    default: 'motorcycle',
  })
  vehicle!: CourierVehicle;

  @Column({
    type: 'enum',
    enum: ['offline', 'available', 'on_route'],
    default: 'offline',
  })
  status!: CourierStatus;

  /** LGPD: location is only collected with explicit and current consent. */
  @Column({ type: 'boolean', default: false })
  locationConsent!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  consentedAt?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;
}
