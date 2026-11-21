import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventoEntrega } from '../../database/entities/evento-entrega.entity';
import {
  Pedido,
  type PedidoStatus,
} from '../../database/entities/pedido.entity';
import { EmpresasService } from '../empresas/empresas.service';
import {
  CriarPedidoDto,
  toPedidoDto,
  type PedidoDto,
} from './dtos/pedido.dto';

/** Transições válidas do ciclo de vida (docs/concepcao.md §3). */
const TRANSICOES: Record<PedidoStatus, PedidoStatus[]> = {
  criado: ['atribuido'],
  atribuido: ['coletado', 'falhou'],
  coletado: ['a_caminho', 'falhou'],
  a_caminho: ['entregue', 'falhou'],
  entregue: [],
  falhou: [],
};

@Injectable()
export class PedidosService {
  constructor(
    @InjectRepository(Pedido)
    private readonly repo: Repository<Pedido>,
    @InjectRepository(EventoEntrega)
    private readonly eventos: Repository<EventoEntrega>,
    private readonly empresas: EmpresasService,
  ) {}

  async criar(empresaId: string, dto: CriarPedidoDto): Promise<PedidoDto> {
    await this.empresas.buscar(empresaId); // garante tenant válido
    const pedido = await this.repo.save(
      this.repo.create({
        clienteNome: dto.clienteNome,
        clienteTelefone: dto.clienteTelefone,
        enderecoTexto: dto.enderecoTexto,
        lat: dto.lat,
        lon: dto.lon,
        valorCobrar: dto.valorCobrar != null ? String(dto.valorCobrar) : null,
        obs: dto.obs,
        empresaId,
        status: 'criado',
      }),
    );
    await this.eventos.save({
      pedidoId: pedido.id,
      tipo: 'criado',
      em: new Date(),
    });
    return toPedidoDto(pedido);
  }

  async listarDaEmpresa(empresaId: string): Promise<PedidoDto[]> {
    await this.empresas.buscar(empresaId);
    const pedidos = await this.repo.find({
      where: { empresaId },
      order: { createdAt: 'DESC' },
    });
    return pedidos.map(toPedidoDto);
  }

  async buscar(id: string): Promise<Pedido> {
    const pedido = await this.repo.findOneBy({ id });
    if (!pedido) throw new NotFoundException(`pedido ${id} não encontrado`);
    return pedido;
  }

  async avancarStatus(
    id: string,
    novo: PedidoStatus,
    meta?: { entregadorId?: string | null; lat?: number; lon?: number; motivo?: string },
  ): Promise<PedidoDto> {
    const pedido = await this.buscar(id);
    if (!TRANSICOES[pedido.status].includes(novo)) {
      throw new BadRequestException(
        `transição ${pedido.status} → ${novo} inválida`,
      );
    }
    pedido.status = novo;
    if (meta?.entregadorId !== undefined) pedido.entregadorId = meta.entregadorId;
    await this.repo.save(pedido);
    await this.eventos.save({
      pedidoId: pedido.id,
      tipo: novo === 'entregue' ? 'entregue' : novo,
      em: new Date(),
      lat: meta?.lat ?? null,
      lon: meta?.lon ?? null,
      payload: meta?.motivo ? { motivo: meta.motivo } : null,
    });
    return toPedidoDto(pedido);
  }
}
