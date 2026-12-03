import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CompanyOwnershipGuard } from '../auth/company-ownership.guard';
import { CaptureService } from './capture.service';
import { ConfirmCaptureDto, PhotoDto } from './dtos/capture.dto';
import { OcrService } from './ocr.service';

/**
 * Batch capture by photo — same API for store and marketplace driver
 * (docs/architecture-concept.md § modes). Session or demo mode; ownership validated in body.
 */
@Controller('capture')
export class CaptureController {
  constructor(
    private readonly service: CaptureService,
    private readonly ocr: OcrService,
  ) {}

  /** OCR health (web shows warning when not configured) */
  @Get('status')
  status() {
    return { ocr: this.ocr.isConfigured };
  }

  /** photo (base64) → editable drafts with coordinates */
  @Post('photo')
  @HttpCode(200)
  photo(@Body() dto: PhotoDto) {
    return this.service.fromPhoto(dto.imageBase64);
  }

  /** confirms drafts → orders (+ optional route in 1 click) */
  @Post('confirm')
  @HttpCode(201)
  @UseGuards(CompanyOwnershipGuard)
  confirm(@Body() dto: ConfirmCaptureDto) {
    return this.service.confirm(dto.companyId, dto);
  }
}

/** driver mode: finds (or creates) the account's own courier */
@Controller('companies/:companyId')
export class SelfCourierController {
  constructor(private readonly service: CaptureService) {}

  @Get('self-courier')
  @UseGuards(CompanyOwnershipGuard)
  async selfCourier(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('name') name?: string,
  ) {
    return this.service.selfCourier(companyId, name ?? 'Driver');
  }
}
