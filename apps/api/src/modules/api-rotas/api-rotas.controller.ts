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
import { Repository } from 'typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';
import {
  ApiKeyGuard,
  type RequisicaoComEmpresa,
} from '../integracoes/api-key.guard';
import { GeocodingService } from '../geocoding/geocoding.service';
import { ApiRotasService } from './api-rotas.service';
import { RateLimiter } from './rate-limiter';
import {
  MatrizDto,
  OtimizarDto,
  RotaDto,
} from './dtos/api-rotas.dto';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

class GeocodeQuery {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  q!: string;
}

/**
 * PRODUCT: Routing-as-a-Service — map + routing + Cravinhos TSP via
 * pay-per-use API (docs/api-rotas.md). Authentication: X-API-Key (same
 * key as order integration), rate limit 60/min, usage accounted
 * per call in ApiKey.usosTotal (billing in phase 2).
 */
@UseGuards(ApiKeyGuard)
@Controller('api/v1')
export class ApiRotasController {
  constructor(
    private readonly service: ApiRotasService,
    private readonly rate: RateLimiter,
    private readonly geocoding: GeocodingService,
    @InjectRepository(ApiKey)
    private readonly chaves: Repository<ApiKey>,
  ) {}

  /** counts the call (fire-and-forget) for usage billing */
  private contar(req: RequisicaoComEmpresa, custo = 1): void {
    this.rate.permitir(req.apiKeyId ?? 'no-key', custo);
    if (req.apiKeyId) {
      void this.chaves
        .createQueryBuilder()
        .update(ApiKey)
        .set({ usosTotal: () => '"usosTotal" + ' + custo })
        .where('id = :id', { id: req.apiKeyId })
        .execute()
        .catch(() => undefined);
    }
  }

  @Post('rota')
  @HttpCode(200)
  rota(@Body() dto: RotaDto, @Req() req: RequisicaoComEmpresa) {
    this.contar(req);
    return this.service.rota(dto.waypoints);
  }

  @Post('matriz')
  @HttpCode(200)
  matriz(@Body() dto: MatrizDto, @Req() req: RequisicaoComEmpresa) {
    this.contar(req);
    return this.service.matriz(dto.pontos);
  }

  @Post('otimizar')
  @HttpCode(200)
  otimizar(@Body() dto: OtimizarDto, @Req() req: RequisicaoComEmpresa) {
    this.contar(req, 2); // TSP custa mais que uma rota simples
    return this.service.otimizar(dto);
  }

  @Get('geocode')
  geocode(@Query() q: GeocodeQuery, @Req() req: RequisicaoComEmpresa) {
    this.contar(req);
    return this.geocoding.buscar(q.q);
  }
}
