import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Company } from '../../database/entities/company.entity';
import {
  type CompanyDto,
  CreateCompanyDto,
  toCompanyDto,
} from './dtos/company.dto';

@Injectable()
export class CompaniesService {
  constructor(
    @InjectRepository(Company)
    private readonly repo: Repository<Company>,
  ) {}

  async create(dto: CreateCompanyDto): Promise<CompanyDto> {
    const slugExists = await this.repo.findOneBy({ slug: dto.slug });
    if (slugExists) {
      throw new ConflictException(`slug "${dto.slug}" already exists`);
    }
    const company = await this.repo.save(this.repo.create(dto));
    return toCompanyDto(company);
  }

  async list(): Promise<CompanyDto[]> {
    const companies = await this.repo.find({ order: { createdAt: 'ASC' } });
    return companies.map(toCompanyDto);
  }

  async findOne(id: string): Promise<Company> {
    const company = await this.repo.findOneBy({ id });
    if (!company) throw new NotFoundException(`company ${id} not found`);
    return company;
  }
}
