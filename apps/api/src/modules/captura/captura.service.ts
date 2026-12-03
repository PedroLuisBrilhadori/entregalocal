import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import { EmpresasService } from '../empresas/empresas.service';
import { GeocodingService } from '../geocoding/geocoding.service';
import { RoteirizacaoService } from '../roteirizacao/roteirizacao.service';
import { OcrService } from './ocr.service';
import { extrairEntregas } from './extrair-entregas';
import type {
  CapturaConfirmarDto,
  RascunhoComCoords,
} from './dtos/captura.dto';

/**
 * Batch capture by photo (marketplace driver persona — and any
 * store that prefers photographing orders over typing): foto → OCR → parser →
 * geocode → editable drafts → confirm creates orders (+optional route).
 */
@Injectable()
export class CapturaService {
  private readonly logger = new Logger(CapturaService.name);

  constructor(
    private readonly ocr: OcrService,
    private readonly geocoding: GeocodingService,
    private readonly empresas: EmpresasService,
    @InjectRepository(Pedido)
    private readonly pedidos: Repository<Pedido>,
    @InjectRepository(Entregador)
    private readonly entregadores: Repository<Entregador>,
    private readonly roteirizacao: RoteirizacaoService,
  ) {}

  /** photo (base64) → delivery drafts with coordinates when found */
  async daFoto(imagemBase64: string): Promise<{
    textoOcr: string;
    rascunhos: RascunhoComCoords[];
  }> {
    const texto = await this.ocr.textoDe(imagemBase64);
    const entregas = extrairEntregas(texto);
    const rascunhos: RascunhoComCoords[] = [];
    for (const e of entregas) {
      let lat: number | null = null;
      let lon: number | null = null;
      try {
        // 3 attempts: full address → without complement (after '-') → street only
        const variantes = [
          e.endereco,
          e.endereco.split(' - ')[0],
          e.endereco.replace(/,\s*\d+.*$/, ''),
        ];
        for (const v of variantes) {
          if (lat != null) break;
          const res = await this.geocoding.buscar(`${v}, Cravinhos, SP`);
          if (res.length > 0) {
            lat = res[0].lat;
            lon = res[0].lon;
          }
        }
      } catch {
        // without geocode the draft proceeds — whoever confirms edits/corrects
      }
      rascunhos.push({ ...e, lat, lon });
    }
    return { textoOcr: texto, rascunhos };
  }

  /**
   * Confirmation of drafts (edited in UI): creates orders and, if
   * requested, already plans the route for the delivery person (the driver themselves, in
   * driver mode). Route origin = store address (headquarters).
   */
  async confirmar(
    empresaId: string,
    dto: CapturaConfirmarDto,
  ): Promise<{
    pedidosCriados: string[];
    rota?: { rotaId: string; ordem: string[]; duracaoMin: number };
    ignorados: number;
  }> {
    const validos = dto.rascunhos.filter(
      (r) => r.endereco?.trim() && r.lat != null && r.lon != null,
    );
    if (validos.length === 0) {
      throw new BadRequestException(
        'no valid drafts — correct addresses without coordinates before confirming',
      );
    }

    const criados: string[] = [];
    for (const r of validos) {
      const p = await this.pedidos.save(
        this.pedidos.create({
          empresaId,
          clienteNome: r.nome?.slice(0, 120) || 'Customer (capture)',
          clienteTelefone: r.telefone?.slice(0, 20) || '(capture)',
          enderecoTexto: r.endereco.slice(0, 200),
          lat: r.lat!,
          lon: r.lon!,
          valorCobrar: r.valorCobrar != null ? String(r.valorCobrar) : null,
          status: 'criado',
        }),
      );
      criados.push(p.id);
    }

    let rota: { rotaId: string; ordem: string[]; duracaoMin: number } | undefined;
    if (dto.planejar && dto.entregadorId) {
      const empresa = await this.empresas.buscar(empresaId);
      const origem = empresa.lat != null && empresa.lon != null
        ? { lat: empresa.lat, lon: empresa.lon }
        : { lat: -21.3403, lon: -47.7292 }; // Cravinhos center (fallback)
      rota = await this.roteirizacao.planejar({
        empresaId,
        entregadorId: dto.entregadorId,
        pedidoIds: criados,
        origem,
        estrategia: dto.estrategia,
      });
    }
    return {
      pedidosCriados: criados,
      rota,
      ignorados: dto.rascunhos.length - validos.length,
    };
  }

  /** driver's own delivery person (driver mode) — idempotent */
  async entregadorProprio(empresaId: string, nome: string): Promise<Entregador> {
    const existente = await this.entregadores.findOneBy({ empresaId });
    if (existente) return existente;
    return this.entregadores.save(
      this.entregadores.create({
        empresaId,
        nome: nome || 'Driver',
        telefone: '(capture)',
        veiculo: 'moto',
      }),
    );
  }
}
