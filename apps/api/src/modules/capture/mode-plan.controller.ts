import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsIn } from 'class-validator';
import { Repository } from 'typeorm';
import { Company } from '../../database/entities/company.entity';
import { CompanyOwnershipGuard } from '../auth/company-ownership.guard';

class ModeDto {
  @IsIn(['store', 'driver'])
  mode!: 'store' | 'driver';
}

class PlanDto {
  @IsIn(['daily', 'weekly', 'monthly'])
  type!: 'daily' | 'weekly' | 'monthly';
}

/**
 * Account mode (store × driver) and plan (free trial · daily · weekly
 * · monthly). Plan activation in pilot does not go through payment — it only marks
 * validity; billing enters in the monetization phase.
 */
@Controller('companies/:companyId')
@UseGuards(CompanyOwnershipGuard)
export class ModePlanController {
  constructor(
    @InjectRepository(Company)
    private readonly companies: Repository<Company>,
  ) {}

  @Get('mode-plan')
  async getModePlan(@Param('companyId', ParseUUIDPipe) id: string) {
    const c = await this.companies.findOneByOrFail({ id });
    return {
      mode: c.mode,
      planType: c.planType,
      planValidUntil: c.planValidUntil?.toISOString() ?? null,
      planActive:
        c.planType === 'trial' ||
        (c.planValidUntil != null && c.planValidUntil.getTime() > Date.now()),
    };
  }

  @Post('mode')
  async setMode(
    @Param('companyId', ParseUUIDPipe) id: string,
    @Body() dto: ModeDto,
  ) {
    await this.companies.update({ id }, { mode: dto.mode });
    return { mode: dto.mode };
  }

  @Post('plan')
  async activatePlan(
    @Param('companyId', ParseUUIDPipe) id: string,
    @Body() dto: PlanDto,
  ) {
    const until = new Date();
    if (dto.type === 'daily') {
      until.setHours(23, 59, 59, 0); // end of workday
    } else if (dto.type === 'weekly') {
      until.setDate(until.getDate() + 7);
    } else {
      until.setMonth(until.getMonth() + 1);
    }
    await this.companies.update(
      { id },
      { planType: dto.type, planValidUntil: until },
    );
    return { planType: dto.type, planValidUntil: until.toISOString() };
  }
}
