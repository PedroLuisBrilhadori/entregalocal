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

/** A "mochila do dia" de um entregador: paradas em sequência otimizada. */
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

  /** dia da rota (data local, sem hora) */
  @Column({ type: 'date' })
  data!: string;

  @Column({ type: 'enum', enum: ['planejada', 'em_andamento', 'concluida'], default: 'planejada' })
  status!: RotaStatus;

  /**
   * Tempo da última parada de volta à matriz (regra: motoboy sempre
   * retorna). Gravado no planejamento para o dashboard não precisar
   * recomputar a matriz OSRM na listagem.
   */
  @Column({ type: 'smallint', nullable: true })
  retornoMin?: number | null;

  @OneToMany('RotaParada', 'rota')
  paradas?: RotaParada[];

  @CreateDateColumn()
  createdAt!: Date;
}
