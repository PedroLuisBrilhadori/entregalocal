import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CompanyOwnershipGuard } from '../auth/company-ownership.guard';
import { CouriersService } from './couriers.service';
import {
  ConsentDto,
  CreateCourierDto,
  toCourierDto,
  UpdateCourierStatusDto,
} from './dtos/courier.dto';

@Controller()
@UseGuards(CompanyOwnershipGuard)
export class CouriersController {
  constructor(private readonly service: CouriersService) {}

  @Post('companies/:companyId/couriers')
  @HttpCode(201)
  create(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateCourierDto,
  ) {
    return this.service.create(companyId, dto);
  }

  @Get('companies/:companyId/couriers')
  list(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return this.service.listByCompany(companyId);
  }

  @Get('couriers/:id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return toCourierDto(await this.service.findOne(id));
  }

  /** today's route — consumed by the courier app */
  @Get('couriers/:id/today-route')
  todayRoute(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.todayRoute(id);
  }

  @Patch('couriers/:id/consent')
  consent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConsentDto,
  ) {
    return this.service.recordConsent(id, dto);
  }

  @Patch('couriers/:id/status')
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourierStatusDto,
  ) {
    return this.service.updateStatus(id, dto.status);
  }
}
