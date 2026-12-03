import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Courier } from '../../database/entities/courier.entity';
import { Route } from '../../database/entities/route.entity';
import { CompaniesService } from '../companies/companies.service';
import {
  ConsentDto,
  type CourierDto,
  CreateCourierDto,
  toCourierDto,
} from './dtos/courier.dto';

@Injectable()
export class CouriersService {
  constructor(
    @InjectRepository(Courier)
    private readonly repo: Repository<Courier>,
    @InjectRepository(Route)
    private readonly routes: Repository<Route>,
    private readonly companies: CompaniesService,
  ) {}

  async create(companyId: string, dto: CreateCourierDto): Promise<CourierDto> {
    await this.companies.findOne(companyId);
    const courier = await this.repo.save(
      this.repo.create({ ...dto, companyId }),
    );
    return toCourierDto(courier);
  }

  async listByCompany(companyId: string): Promise<CourierDto[]> {
    await this.companies.findOne(companyId);
    const couriers = await this.repo.find({
      where: { companyId },
      order: { name: 'ASC' },
    });
    return couriers.map(toCourierDto);
  }

  async findOne(id: string): Promise<Courier> {
    const courier = await this.repo.findOneBy({ id });
    if (!courier) throw new NotFoundException(`courier ${id} not found`);
    return courier;
  }

  /** LGPD: telemetry is only accepted from couriers with current consent. */
  async requireConsent(id: string): Promise<void> {
    const courier = await this.findOne(id);
    if (!courier.locationConsent) {
      throw new BadRequestException(
        'courier without location consent (LGPD)',
      );
    }
  }

  async recordConsent(id: string, dto: ConsentDto): Promise<CourierDto> {
    const courier = await this.findOne(id);
    courier.locationConsent = dto.consent;
    courier.consentedAt = dto.consent ? new Date() : null;
    return toCourierDto(await this.repo.save(courier));
  }

  async updateStatus(
    id: string,
    status: Courier['status'],
  ): Promise<CourierDto> {
    const courier = await this.findOne(id);
    courier.status = status;
    return toCourierDto(await this.repo.save(courier));
  }

  /** today's route for the courier app (null if there is no planned route) */
  async todayRoute(id: string): Promise<Route | null> {
    await this.findOne(id);
    const today = new Date().toISOString().slice(0, 10);
    return this.routes.findOne({
      where: { courierId: id, date: today },
      relations: { stops: { order: true } },
      order: { createdAt: 'DESC' },
    });
  }
}
