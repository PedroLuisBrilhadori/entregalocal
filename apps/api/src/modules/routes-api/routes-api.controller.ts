import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Repository } from 'typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';
import { GeocodingService } from '../geocoding/geocoding.service';
import {
  ApiKeyGuard,
  type RequestWithCompany,
} from '../integrations/api-key.guard';
import { MatrixDto, OptimizeDto, RouteDto } from './dtos/routes-api.dto';
import { RateLimiter } from './rate-limiter';
import { RoutesApiService } from './routes-api.service';

class GeocodeQuery {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  q!: string;
}

/**
 * PRODUCT: Routing-as-a-Service — map + routing + Cravinhos TSP via
 * pay-per-use API (docs/routes-api.md). Authentication: X-API-Key (same
 * key as order integration), rate limit 60/min, usage accounted
 * per call in ApiKey.totalUses (billing in phase 2).
 */
@UseGuards(ApiKeyGuard)
@Controller('api/v1')
export class RoutesApiController {
  constructor(
    private readonly service: RoutesApiService,
    private readonly rate: RateLimiter,
    private readonly geocoding: GeocodingService,
    @InjectRepository(ApiKey)
    private readonly keys: Repository<ApiKey>,
  ) {}

  /** counts the call (fire-and-forget) for usage billing */
  private count(req: RequestWithCompany, cost = 1): void {
    this.rate.allow(req.apiKeyId ?? 'no-key', cost);
    if (req.apiKeyId) {
      void this.keys
        .createQueryBuilder()
        .update(ApiKey)
        .set({ totalUses: () => '"totalUses" + ' + cost })
        .where('id = :id', { id: req.apiKeyId })
        .execute()
        .catch(() => undefined);
    }
  }

  @Post('route')
  @HttpCode(200)
  route(@Body() dto: RouteDto, @Req() req: RequestWithCompany) {
    this.count(req);
    return this.service.route(dto.waypoints);
  }

  @Post('matrix')
  @HttpCode(200)
  matrix(@Body() dto: MatrixDto, @Req() req: RequestWithCompany) {
    this.count(req);
    return this.service.matrix(dto.points);
  }

  @Post('optimize')
  @HttpCode(200)
  optimize(@Body() dto: OptimizeDto, @Req() req: RequestWithCompany) {
    this.count(req, 2); // TSP costs more than a simple route
    return this.service.optimize(dto);
  }

  @Get('geocode')
  geocode(@Query() q: GeocodeQuery, @Req() req: RequestWithCompany) {
    this.count(req);
    return this.geocoding.search(q.q);
  }
}
