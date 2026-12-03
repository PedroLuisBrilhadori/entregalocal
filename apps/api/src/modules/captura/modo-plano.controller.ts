import { Controller, Body, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Empresa } from '../../database/entities/empresa.entity';
import { PosseEmpresaGuard } from '../auth/posse-empresa.guard';

class ModoDto {
  @IsIn(['loja', 'motorista'])
  modo!: 'loja' | 'motorista';
}

class PlanoDto {
  @IsIn(['diario', 'semanal', 'mensal'])
  tipo!: 'diario' | 'semanal' | 'mensal';
}

/**
 * Account mode (store × driver) and plan (free trial · daily · weekly
 * · monthly). Plan activation in pilot does not go through payment — it only marks
 * validity; billing enters in the monetization phase.
 */
@Controller('empresas/:empresaId')
@UseGuards(PosseEmpresaGuard)
export class ModoPlanoController {
  constructor(
    @InjectRepository(Empresa)
    private readonly empresas: Repository<Empresa>,
  ) {}

  @Get('modo-plano')
  async ver(@Param('empresaId', ParseUUIDPipe) id: string) {
    const e = await this.empresas.findOneByOrFail({ id });
    return {
      modo: e.modo,
      planoTipo: e.planoTipo,
      planoValidoAte: e.planoValidoAte?.toISOString() ?? null,
      planoAtivo:
        e.planoTipo === 'teste' ||
        (e.planoValidoAte != null && e.planoValidoAte.getTime() > Date.now()),
    };
  }

  @Post('modo')
  async definirModo(
    @Param('empresaId', ParseUUIDPipe) id: string,
    @Body() dto: ModoDto,
  ) {
    await this.empresas.update({ id }, { modo: dto.modo });
    return { modo: dto.modo };
  }

  @Post('plano')
  async ativarPlano(
    @Param('empresaId', ParseUUIDPipe) id: string,
    @Body() dto: PlanoDto,
  ) {
    const ate = new Date();
    if (dto.tipo === 'diario') {
      ate.setHours(23, 59, 59, 0); // end of workday
    } else if (dto.tipo === 'semanal') {
      ate.setDate(ate.getDate() + 7);
    } else {
      ate.setMonth(ate.getMonth() + 1);
    }
    await this.empresas.update({ id }, { planoTipo: dto.tipo, planoValidoAte: ate });
    return { planoTipo: dto.tipo, planoValidoAte: ate.toISOString() };
  }
}
