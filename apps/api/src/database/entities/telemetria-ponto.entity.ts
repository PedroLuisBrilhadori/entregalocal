import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Entregador } from './entregador.entity';

/**
 * Ponto de trajeto coletado pelo app do motoboy — chega SEMPRE em batch
 * (2–5 min ou evento), nunca streaming. Ver docs/concepcao.md §5.
 */
@Entity('telemetria_pontos')
@Index(['entregadorId', 'capturadoEm'])
export class TelemetriaPonto {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  entregadorId!: string;

  @ManyToOne('Entregador', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'entregadorId' })
  entregador?: Entregador;

  @Column({ type: 'uuid', nullable: true })
  rotaId?: string | null;

  @Column({ type: 'double precision' })
  lat!: number;

  @Column({ type: 'double precision' })
  lon!: number;

  @Column({ type: 'real', nullable: true })
  velocidadeKmh?: number | null;

  /** alimenta o relatório "bateria gasta por jornada" (argumento de venda) */
  @Column({ type: 'real', nullable: true })
  nivelBateria?: number | null;

  @Column({ type: 'real', nullable: true })
  precisaoM?: number | null;

  /** estado do tracking no momento da captura (parado/em_movimento/ao_vivo/reserva) */
  @Column({ type: 'varchar', length: 16, nullable: true })
  estado?: string | null;

  /** quando o ponto foi capturado no aparelho (relojo local do motoboy) */
  @Column({ type: 'timestamptz' })
  capturadoEm!: Date;

  /** quando o server recebeu o batch */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  recebidoEm!: Date;
}
