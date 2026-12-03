import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CapturaService } from './captura.service';
import { OcrService } from './ocr.service';
import { CapturaConfirmarDto, FotoDto } from './dtos/captura.dto';
import { PosseEmpresaGuard } from '../auth/posse-empresa.guard';

/**
 * Batch capture by photo — same API for store and marketplace driver
 * (docs/concepcao.md § modes). Session or demo mode; ownership validated in body.
 */
@Controller('captura')
export class CapturaController {
  constructor(
    private readonly service: CapturaService,
    private readonly ocr: OcrService,
  ) {}

  /** OCR health (web shows warning when not configured) */
  @Get('status')
  status() {
    return { ocr: this.ocr.configurado };
  }

  /** photo (base64) → editable drafts with coordinates */
  @Post('foto')
  @HttpCode(200)
  foto(@Body() dto: FotoDto) {
    return this.service.daFoto(dto.imagemBase64);
  }

  /** confirms drafts → orders (+ optional route in 1 click) */
  @Post('confirmar')
  @HttpCode(201)
  @UseGuards(PosseEmpresaGuard)
  confirmar(@Body() dto: CapturaConfirmarDto) {
    return this.service.confirmar(dto.empresaId, dto);
  }
}

/** driver mode: finds (or creates) the account's own delivery person */
@Controller('empresas/:empresaId')
export class EntregadorProprioController {
  constructor(private readonly service: CapturaService) {}

  @Get('entregador-proprio')
  @UseGuards(PosseEmpresaGuard)
  async proprio(
    @Param('empresaId', ParseUUIDPipe) empresaId: string,
    @Query('nome') nome?: string,
  ) {
    return this.service.entregadorProprio(empresaId, nome ?? 'Driver');
  }
}
