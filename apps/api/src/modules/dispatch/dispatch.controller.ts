import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { DispatchService } from './dispatch.service';
import { EvaluateReloadDto } from './dtos/evaluate-reload.dto';

@Controller('dispatch')
export class DispatchController {
  constructor(private readonly service: DispatchService) {}

  /**
   * Order ready at store → dispatch recommendation: divert whoever is on
   * route (scenario B), wait for natural return (A) or send an available one.
   */
  @Post('evaluate-reload')
  @HttpCode(200)
  evaluate(@Body() dto: EvaluateReloadDto) {
    return this.service.evaluateReload(dto.companyId, dto.newOrderId);
  }
}
