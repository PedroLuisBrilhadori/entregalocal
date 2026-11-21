import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TelemetriaPonto } from '../../database/entities/telemetria-ponto.entity';
import { EntregadoresService } from '../entregadores/entregadores.service';
import type { TelemetriaBatchDto } from './dtos/telemetria-batch.dto';

@Injectable()
export class TelemetriaService {
  constructor(
    @InjectRepository(TelemetriaPonto)
    private readonly repo: Repository<TelemetriaPonto>,
    private readonly entregadores: EntregadoresService,
  ) {}

  /**
   * Recebe o batch (2–5 min de pontos ou disparo por evento). Aceita apenas
   * de entregador com consentimento vigente — regra LGPD do repo.
   */
  async registrarBatch(dto: TelemetriaBatchDto): Promise<{ aceitos: number }> {
    await this.entregadores.exigirConsentimento(dto.entregadorId);
    const linhas = dto.pontos.map((p) =>
      this.repo.create({
        entregadorId: dto.entregadorId,
        rotaId: dto.rotaId ?? null,
        lat: p.lat,
        lon: p.lon,
        velocidadeKmh: p.velocidadeKmh ?? null,
        nivelBateria: p.nivelBateria ?? null,
        precisaoM: p.precisaoM ?? null,
        estado: p.estado ?? null,
        capturadoEm: new Date(p.capturadoEm),
      }),
    );
    await this.repo.save(linhas);
    return { aceitos: linhas.length };
  }
}
