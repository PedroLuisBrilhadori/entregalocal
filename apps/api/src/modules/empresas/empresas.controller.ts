import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { EmpresasService } from './empresas.service';
import { CriarEmpresaDto, toEmpresaDto } from './dtos/empresa.dto';

@Controller('empresas')
export class EmpresasController {
  constructor(private readonly service: EmpresasService) {}

  @Post()
  @HttpCode(201)
  criar(@Body() dto: CriarEmpresaDto) {
    return this.service.criar(dto).then((e) => e);
  }

  @Get()
  listar() {
    return this.service.listar();
  }

  @Get(':id')
  async buscar(@Param('id') id: string) {
    return toEmpresaDto(await this.service.buscar(id));
  }
}
