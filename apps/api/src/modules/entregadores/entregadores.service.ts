import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { Rota } from '../../database/entities/rota.entity';
import { EmpresasService } from '../empresas/empresas.service';
import {
  ConsentimentoDto,
  CriarEntregadorDto,
  toEntregadorDto,
  type EntregadorDto,
} from './dtos/entregador.dto';

@Injectable()
export class EntregadoresService {
  constructor(
    @InjectRepository(Entregador)
    private readonly repo: Repository<Entregador>,
    @InjectRepository(Rota)
    private readonly rotas: Repository<Rota>,
    private readonly empresas: EmpresasService,
  ) {}

  async criar(empresaId: string, dto: CriarEntregadorDto): Promise<EntregadorDto> {
    await this.empresas.buscar(empresaId);
    const e = await this.repo.save(this.repo.create({ ...dto, empresaId }));
    return toEntregadorDto(e);
  }

  async listarDaEmpresa(empresaId: string): Promise<EntregadorDto[]> {
    await this.empresas.buscar(empresaId);
    const entregadores = await this.repo.find({
      where: { empresaId },
      order: { nome: 'ASC' },
    });
    return entregadores.map(toEntregadorDto);
  }

  async buscar(id: string): Promise<Entregador> {
    const e = await this.repo.findOneBy({ id });
    if (!e) throw new NotFoundException(`entregador ${id} não encontrado`);
    return e;
  }

  /** LGPD: telemetria só é aceita de entregador com consentimento vigente. */
  async exigirConsentimento(id: string): Promise<void> {
    const e = await this.buscar(id);
    if (!e.consentimentoLocalizacao) {
      throw new BadRequestException(
        'entregador sem consentimento de localização (LGPD)',
      );
    }
  }

  async registrarConsentimento(id: string, dto: ConsentimentoDto): Promise<EntregadorDto> {
    const e = await this.buscar(id);
    e.consentimentoLocalizacao = dto.consentir;
    e.consentidoEm = dto.consentir ? new Date() : null;
    return toEntregadorDto(await this.repo.save(e));
  }

  async atualizarStatus(id: string, status: Entregador['status']): Promise<EntregadorDto> {
    const e = await this.buscar(id);
    e.status = status;
    return toEntregadorDto(await this.repo.save(e));
  }

  /** rota de hoje p/ o app do motoboy (null se não há rota planejada) */
  async rotaHoje(id: string): Promise<Rota | null> {
    await this.buscar(id);
    const hoje = new Date().toISOString().slice(0, 10);
    return this.rotas.findOne({
      where: { entregadorId: id, data: hoje },
      relations: { paradas: { pedido: true } },
      order: { createdAt: 'DESC' },
    });
  }
}
