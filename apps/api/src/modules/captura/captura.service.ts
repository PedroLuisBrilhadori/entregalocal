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
 * Captura de lote por foto (persona motorista de marketplace — e qualquer
 * loja que prefira fotografar a comanda a digitar): foto → OCR → parser →
 * geocode → rascunhos editáveis → confirmar cria pedidos (+rota opcional).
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

  /** foto (base64) → rascunhos de entrega com coordenadas quando acha */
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
        // 3 tentativas: endereço completo → sem complemento (após '-') → só a via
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
        // sem geocode o rascunho segue — quem confirma edita/corrige
      }
      rascunhos.push({ ...e, lat, lon });
    }
    return { textoOcr: texto, rascunhos };
  }

  /**
   * Confirmação dos rascunhos (editados na UI): cria os pedidos e, se
   * pediu, já planeja a rota para o entregador (o próprio motorista, no
   * modo motorista). Origem da rota = endereço da empresa (matriz).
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
        'nenhum rascunho válido — corrija endereços sem coordenada antes de confirmar',
      );
    }

    const criados: string[] = [];
    for (const r of validos) {
      const p = await this.pedidos.save(
        this.pedidos.create({
          empresaId,
          clienteNome: r.nome?.slice(0, 120) || 'Cliente (captura)',
          clienteTelefone: r.telefone?.slice(0, 20) || '(captura)',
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
        : { lat: -21.3403, lon: -47.7292 }; // centro de Cravinhos (fallback)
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

  /** entregador próprio do motorista (modo motorista) — idempotente */
  async entregadorProprio(empresaId: string, nome: string): Promise<Entregador> {
    const existente = await this.entregadores.findOneBy({ empresaId });
    if (existente) return existente;
    return this.entregadores.save(
      this.entregadores.create({
        empresaId,
        nome: nome || 'Motorista',
        telefone: '(captura)',
        veiculo: 'moto',
      }),
    );
  }
}
