import {
  Column,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

export type GeocodingResultado = {
  label: string;
  lat: number;
  lon: number;
  tipo: string;
};

/**
 * Cache de geocoding (Nominatim público tem política de uso justo ~1 req/s).
 * Endereço de cidade pequena quase não muda: TTL longo, hit quase sempre.
 */
@Entity('geocoding_cache')
@Index(['atualizadoEm'])
export class GeocodingCache {
  /** query normalizada (minúsculas, sem acento, espaços colapsados) */
  @PrimaryColumn({ type: 'varchar', length: 200 })
  query!: string;

  @Column({ type: 'jsonb' })
  resultados!: GeocodingResultado[];

  @UpdateDateColumn()
  atualizadoEm!: Date;
}
