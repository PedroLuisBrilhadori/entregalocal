import { Controller, Get, Query } from '@nestjs/common';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { GeocodingService } from './geocoding.service';

class SearchQuery {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  q!: string;
}

@Controller('geocoding')
export class GeocodingController {
  constructor(private readonly service: GeocodingService) {}

  /** address autocomplete (Nominatim proxy + 30-day local cache) */
  @Get('search')
  search(@Query() query: SearchQuery) {
    return this.service.search(query.q);
  }
}
