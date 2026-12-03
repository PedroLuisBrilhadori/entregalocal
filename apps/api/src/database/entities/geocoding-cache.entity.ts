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
 * Geocoding cache (public Nominatim has fair use policy ~1 req/s).
 * Small town address almost never changes: long TTL, cache hit almost always.
 */
@Entity('geocoding_cache')
@Index(['atualizadoEm'])
export class GeocodingCache {
  /** normalized query (lowercase, unaccented, collapsed spaces) */
  @PrimaryColumn({ type: 'varchar', length: 200 })
  query!: string;

  @Column({ type: 'jsonb' })
  resultados!: GeocodingResultado[];

  @UpdateDateColumn()
  atualizadoEm!: Date;
}
