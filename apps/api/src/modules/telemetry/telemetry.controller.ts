import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { TelemetryBatchDto } from './dtos/telemetry-batch.dto';
import { TelemetryService } from './telemetry.service';

@Controller('telemetry')
export class TelemetryController {
  constructor(private readonly service: TelemetryService) {}

  @Post('batch')
  @HttpCode(200)
  record(@Body() dto: TelemetryBatchDto) {
    return this.service.recordBatch(dto);
  }
}
