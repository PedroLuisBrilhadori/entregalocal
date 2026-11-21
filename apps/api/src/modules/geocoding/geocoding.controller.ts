import { Controller, Get, Query } from '@nestjs/common';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { GeocodingService } from './geocoding.service';

class BuscarQuery {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  q!: string;
}

@Controller('geocoding')
export class GeocodingController {
  constructor(private readonly service: GeocodingService) {}

  /** autocomplete de endereço (proxy Nominatim + cache local de 30 dias) */
  @Get('buscar')
  buscar(@Query() query: BuscarQuery) {
    return this.service.buscar(query.q);
  }
}
