import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type EntregadorVeiculo = 'moto' | 'bicicleta' | 'carro';
export type EntregadorStatus = 'offline' | 'disponivel' | 'em_rota';

@Entity('entregadores')
@Index(['empresaId'])
export class Entregador {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  empresaId!: string;

  @Column({ type: 'varchar', length: 120 })
  nome!: string;

  @Column({ type: 'varchar', length: 20 })
  telefone!: string;

  @Column({ type: 'enum', enum: ['moto', 'bicicleta', 'carro'], default: 'moto' })
  veiculo!: EntregadorVeiculo;

  @Column({ type: 'enum', enum: ['offline', 'disponivel', 'em_rota'], default: 'offline' })
  status!: EntregadorStatus;

  /** LGPD: localização só é coletada com consentimento explícito e vigente. */
  @Column({ type: 'boolean', default: false })
  consentimentoLocalizacao!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  consentidoEm?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;
}
