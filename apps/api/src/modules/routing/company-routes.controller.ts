import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CompanyOwnershipGuard } from '../auth/company-ownership.guard';
import { ListRoutesQueryDto } from './dtos/list-routes.dto';
import { RoutingService } from './routing.service';

/** route listing for the dashboard (endpoint lives in routing module) */
@Controller('companies/:companyId/routes')
@UseGuards(CompanyOwnershipGuard)
export class CompanyRoutesController {
  constructor(private readonly service: RoutingService) {}

  @Get()
  list(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query() query: ListRoutesQueryDto,
  ) {
    return this.service.listByCompany(companyId, query.date);
  }
}
