import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CapturaService } from './captura.service';
import { OcrService } from './ocr.service';
import { CapturaConfirmarDto, FotoDto } from './dtos/captura.dto';
import { PosseEmpresaGuard } from '../auth/posse-empresa.guard';

/**
 * Captura de lote por foto — mesma API para loja e motorista de marketplace
 * (docs/concepcao.md § modos). Sessão ou modo demo; posse validada no body.
 */
@Controller('captura')
export class CapturaController {
  constructor(
    private readonly service: CapturaService,
    private readonly ocr: OcrService,
  ) {}

  /** saúde do OCR (web mostra aviso quando não configurado) */
  @Get('status')
  status() {
    return { ocr: this.ocr.configurado };
  }

  /** foto (base64) → rascunhos editáveis com coordenadas */
  @Post('foto')
  @HttpCode(200)
  foto(@Body() dto: FotoDto) {
    return this.service.daFoto(dto.imagemBase64);
  }

  /** confirma rascunhos → pedidos (+ rota opcional em 1 clique) */
  @Post('confirmar')
  @HttpCode(201)
  @UseGuards(PosseEmpresaGuard)
  confirmar(@Body() dto: CapturaConfirmarDto) {
    return this.service.confirmar(dto.empresaId, dto);
  }
}

/** modo motorista: acha (ou cria) o entregador próprio da conta */
@Controller('empresas/:empresaId')
export class EntregadorProprioController {
  constructor(private readonly service: CapturaService) {}

  @Get('entregador-proprio')
  @UseGuards(PosseEmpresaGuard)
  async proprio(
    @Param('empresaId', ParseUUIDPipe) empresaId: string,
    @Query('nome') nome?: string,
  ) {
    return this.service.entregadorProprio(empresaId, nome ?? 'Motorista');
  }
}
