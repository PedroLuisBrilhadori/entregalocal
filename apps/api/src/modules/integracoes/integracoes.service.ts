import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'node:crypto';
import { ApiKey } from '../../database/entities/api-key.entity';
import { EmpresasService } from '../empresas/empresas.service';
import { PedidosService } from '../pedidos/pedidos.service';
import { GeocodingService } from '../geocoding/geocoding.service';
import type { PedidoDto } from '../pedidos/dtos/pedido.dto';
import type { PedidoExternoDto } from './dtos/integracoes.dto';

export class ChaveCriadaDto {
  id!: string;
  nome!: string;
  /** exibida UMA vez — guardamos só o hash */
  chave!: string;
}

@Injectable()
export class IntegracoesService {
  constructor(
    @InjectRepository(ApiKey)
    private readonly chaves: Repository<ApiKey>,
    private readonly empresas: EmpresasService,
    private readonly pedidos: PedidosService,
    private readonly geocoding: GeocodingService,
  ) {}

  async criarChave(empresaId: string, nome: string): Promise<ChaveCriadaDto> {
    await this.empresas.buscar(empresaId);
    const chave = `el_${randomBytes(24).toString('base64url')}`;
    const entidade = await this.chaves.save(
      this.chaves.create({
        empresaId,
        nome,
        chaveHash: (await import('./api-key.guard')).ApiKeyGuard.hash(chave),
        prefixo: chave.slice(0, 11),
      }),
    );
    return { id: entidade.id, nome, chave };
  }

  async listarChaves(empresaId: string) {
    await this.empresas.buscar(empresaId);
    const chaves = await this.chaves.find({
      where: { empresaId },
      order: { createdAt: 'DESC' },
    });
    // nunca devolve hash nem a chave — só o prefixo identificável
    return chaves.map((c) => ({
      id: c.id,
      nome: c.nome,
      prefixo: c.prefixo,
      ativo: c.ativo,
      ultimoUsoEm: c.ultimoUsoEm?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    }));
  }

  async revogar(id: string) {
    const chave = await this.chaves.findOneBy({ id });
    if (!chave) throw new NotFoundException(`chave ${id} não encontrada`);
    chave.ativo = false;
    await this.chaves.save(chave);
    return { revogada: true };
  }

  /**
   * Pedido vindo de sistema parceiro. Sem lat/lon, resolve o endereço via
   * geocoding (cache 30d) para o pedido já nascer elegível à roteirização.
   */
  async criarPedidoExterno(
    empresaId: string,
    dto: PedidoExternoDto,
  ): Promise<PedidoDto & { georreferenciado: boolean }> {
    await this.empresas.buscar(empresaId);
    let lat: number | undefined;
    let lon: number | undefined;
    try {
      // sufixo "Cravinhos, SP" melhora a precisão do Nominatim no piloto
      const resultados = await this.geocoding.buscar(
        `${dto.enderecoTexto}, Cravinhos, SP`,
      );
      if (resultados.length > 0) {
        lat = resultados[0].lat;
        lon = resultados[0].lon;
      }
    } catch {
      // geocoding é opcional: pedido entra sem coordenada e o dashboard avisa
    }
    const pedido = await this.pedidos.criar(empresaId, {
      clienteNome: dto.clienteNome,
      clienteTelefone: dto.clienteTelefone,
      enderecoTexto: dto.enderecoTexto,
      lat,
      lon,
      // R$ 0,00 no dashboard significaria "grátis" — sem valor do parceiro,
      // o campo fica null ("—" na UI) e o comerciante preenche se quiser
      valorCobrar: dto.valorCobrar,
      obs: dto.referenciaExterna
        ? `[ref ${dto.referenciaExterna}]${dto.obs ? ' ' + dto.obs : ''}`
        : dto.obs,
    });
    return { ...pedido, georreferenciado: lat != null && lon != null };
  }

  async listarPedidosExternos(
    empresaId: string,
    status?: string,
  ): Promise<PedidoDto[]> {
    const pedidos = await this.pedidos.listarDaEmpresa(empresaId);
    if (!status) return pedidos;
    return pedidos.filter((p) => p.status === status);
  }
}
