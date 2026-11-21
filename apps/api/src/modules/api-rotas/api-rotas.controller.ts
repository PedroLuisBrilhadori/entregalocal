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
 * PRODUTO: Routing-as-a-Service — mapa + roteamento + TSP de Cravinhos via
 * API paga por uso (docs/api-rotas.md). Autenticação: X-API-Key (mesma
 * chave da integração de pedidos), rate limit 60/min, uso contabilizado
 * por chamada em ApiKey.usosTotal (faturamento na fase 2).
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

  /** conta a chamada (fire-and-forget) para o faturamento por uso */
  private contar(req: RequisicaoComEmpresa, custo = 1): void {
    this.rate.permitir(req.apiKeyId ?? 'sem-chave', custo);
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
