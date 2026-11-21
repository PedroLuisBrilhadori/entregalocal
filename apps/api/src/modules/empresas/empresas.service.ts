import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Empresa } from '../../database/entities/empresa.entity';
import { CriarEmpresaDto, toEmpresaDto, type EmpresaDto } from './dtos/empresa.dto';

@Injectable()
export class EmpresasService {
  constructor(
    @InjectRepository(Empresa)
    private readonly repo: Repository<Empresa>,
  ) {}

  async criar(dto: CriarEmpresaDto): Promise<EmpresaDto> {
    const slugExiste = await this.repo.findOneBy({ slug: dto.slug });
    if (slugExiste) throw new ConflictException(`slug "${dto.slug}" já existe`);
    const empresa = await this.repo.save(this.repo.create(dto));
    return toEmpresaDto(empresa);
  }

  async listar(): Promise<EmpresaDto[]> {
    const empresas = await this.repo.find({ order: { createdAt: 'ASC' } });
    return empresas.map(toEmpresaDto);
  }

  async buscar(id: string): Promise<Empresa> {
    const empresa = await this.repo.findOneBy({ id });
    if (!empresa) throw new NotFoundException(`empresa ${id} não encontrada`);
    return empresa;
  }
}
