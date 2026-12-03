import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiKeyGuard, type RequestWithCompany } from './api-key.guard';
import { CreateApiKeyDto, ExternalOrderDto } from './dtos/integrations.dto';
import { IntegrationsService } from './integrations.service';

/**
 * Public v1 surface for merchant systems (POS, digital menu,
 * ERP). Authentication via X-API-Key (database hash; see ApiKeyGuard).
 */
@UseGuards(ApiKeyGuard)
@Controller('integrations/v1')
export class IntegrationsV1Controller {
  constructor(private readonly service: IntegrationsService) {}

  @Post('orders')
  @HttpCode(201)
  createOrder(
    @Body() dto: ExternalOrderDto,
    @Req() req: RequestWithCompany,
  ) {
    return this.service.createExternalOrder(req.companyId!, dto);
  }

  @Get('orders')
  listOrders(
    @Query('status') status: string | undefined,
    @Req() req: RequestWithCompany,
  ) {
    return this.service.listExternalOrders(req.companyId!, status);
  }
}

/** Key management — lives in the dashboard (real auth in phase 2). */
@Controller()
export class ApiKeysController {
  constructor(private readonly service: IntegrationsService) {}

  @Post('companies/:companyId/api-keys')
  @HttpCode(201)
  create(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateApiKeyDto,
  ) {
    return this.service.createKey(companyId, dto.name);
  }

  @Get('companies/:companyId/api-keys')
  list(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return this.service.listKeys(companyId);
  }

  @Delete('api-keys/:id')
  @HttpCode(200)
  revoke(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.revoke(id);
  }
}
