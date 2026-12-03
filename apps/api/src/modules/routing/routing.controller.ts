import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  CompanyOwnershipGuard,
  type RequestWithToken,
} from '../auth/company-ownership.guard';
import { PlanBatchDto } from './dtos/plan-batch.dto';
import { PlanRouteDto } from './dtos/plan-route.dto';
import { RoutingService } from './routing.service';

@Controller('routes')
export class RoutingController {
  constructor(private readonly service: RoutingService) {}

  /** builds today's route (optimized sequence + ETAs) */
  @Post('plan')
  @HttpCode(201)
  plan(@Body() dto: PlanRouteDto) {
    return this.service.plan({
      companyId: dto.companyId,
      courierId: dto.courierId,
      orderIds: dto.orderIds,
      origin: { lat: dto.originLat, lon: dto.originLon },
      strategy: dto.strategy,
    });
  }

  /** multi-courier batch: N orders → K couriers (sweep + 2-opt) */
  @Post('plan-batch')
  @HttpCode(201)
  planBatch(@Body() dto: PlanBatchDto) {
    return this.service.planBatch({
      companyId: dto.companyId,
      courierIds: dto.courierIds,
      orderIds: dto.orderIds,
      origin: { lat: dto.originLat, lon: dto.originLon },
      strategy: dto.strategy,
    });
  }

  /** deletes route — stop orders return to 'created' (replacement) */
  @Delete(':id')
  @UseGuards(CompanyOwnershipGuard)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestWithToken,
  ) {
    return this.service.remove(id, {
      allowedCompanyId: req.tokenCompanyId,
    });
  }
}
