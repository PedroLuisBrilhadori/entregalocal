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
    if (!e) throw new NotFoundException(`delivery driver ${id} not found`);
    return e;
  }

  /** LGPD: telemetry is only accepted from delivery drivers with current consent. */
  async exigirConsentimento(id: string): Promise<void> {
    const e = await this.buscar(id);
    if (!e.consentimentoLocalizacao) {
      throw new BadRequestException(
        'delivery driver without location consent (LGPD)',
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

  /** today's route for the motoboy app (null if there is no planned route) */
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
