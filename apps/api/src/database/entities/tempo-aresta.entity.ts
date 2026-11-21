import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * O "aprende com o uso": tempo real observado por aresta × faixa horária,
 * recalibrando os pesos do OSRM. GLOBAL (não por empresa) — o trânsito da
 * cidade beneficia todas as empresas (efeito rede). Fase 2.
 */
@Entity('tempo_arestas')
@Index(['arestaId', 'faixaHoraria'], { unique: true })
export class TempoAresta {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** id do way OSM (ou hash origem→destino) */
  @Column({ type: 'varchar', length: 64 })
  arestaId!: string;

  /** faixa horária (ex.: "11:30-13:00") ou dia-da-semana+faixa */
  @Column({ type: 'varchar', length: 24 })
  faixaHoraria!: string;

  /** mediana móvel em segundos */
  @Column({ type: 'integer' })
  tempoMedioS!: number;

  @Column({ type: 'integer', default: 0 })
  amostras!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  atualizadoEm!: Date;
}
