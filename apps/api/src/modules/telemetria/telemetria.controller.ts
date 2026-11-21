import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { TelemetriaService } from './telemetria.service';
import { TelemetriaBatchDto } from './dtos/telemetria-batch.dto';

@Controller('telemetria')
export class TelemetriaController {
  constructor(private readonly service: TelemetriaService) {}

  @Post('batch')
  @HttpCode(200)
  registrar(@Body() dto: TelemetriaBatchDto) {
    return this.service.registrarBatch(dto);
  }
}
