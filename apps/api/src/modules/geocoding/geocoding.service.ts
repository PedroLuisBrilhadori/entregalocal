import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import {
  GeocodingCache,
  type GeocodingResultado,
} from '../../database/entities/geocoding-cache.entity';

/** viewbox of the municipality of Cravinhos (docs/artefatos/poly.json) — prioritizes local */
const VIEWBOX = '-47.9069,-21.4280,-47.6297,-21.1960';
const TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);

  constructor(
    @InjectRepository(GeocodingCache)
    private readonly cache: Repository<GeocodingCache>,
  ) {}

  async buscar(q: string): Promise<GeocodingResultado[]> {
    const chave = this.normalizar(q);
    if (chave.length < 3) return [];

    const emCache = await this.cache.findOneBy({
      query: chave,
      atualizadoEm: MoreThan(new Date(Date.now() - TTL_MS)),
    });
    if (emCache) return emCache.resultados;

    let resultados: GeocodingResultado[] = [];
    try {
      const url =
        'https://nominatim.openstreetmap.org/search' +
        `?q=${encodeURIComponent(q)}` +
        '&format=jsonv2&limit=5&countrycodes=br' +
        `&viewbox=${VIEWBOX}&addressdetails=0`;
      const r = await fetch(url, {
        headers: {
          // public Nominatim policy: identifiable UA mandatory
          'User-Agent': 'entregalocal/0.1 (github.com/PedroLuisBrilhadori)',
          'Accept-Language': 'pt-BR',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (r.ok) {
        const bruto = (await r.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
          type?: string;
        }>;
        resultados = bruto.map((x) => ({
          label: x.display_name,
          lat: Number(x.lat),
          lon: Number(x.lon),
          tipo: x.type ?? '',
        }));
      } else {
        this.logger.warn(`Nominatim HTTP ${r.status}`);
      }
    } catch (e) {
      // fail-soft: without geocoding the app continues (manual typing remains possible)
      this.logger.warn(`Nominatim unavailable: ${String(e)}`);
      return [];
    }

    await this.cache.upsert({ query: chave, resultados }, ['query']);
    return resultados;
  }

  private normalizar(q: string): string {
    return q
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
  }
}
