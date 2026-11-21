import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { LoginDto, RegistroDto } from './dtos/auth.dto';
import { PosseEmpresaGuard, type RequisicaoComToken } from './posse-empresa.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly service: AuthService,
    private readonly jwt: JwtService,
  ) {}

  /** cadastro self-service da loja (onboarding do piloto) */
  @Post('registro')
  @HttpCode(201)
  registro(@Body() dto: RegistroDto) {
    return this.service.registro(dto);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.service.login(dto);
  }

  /** valida o token e devolve a sessão (usado na carga do dashboard) */
  @Get('me')
  @HttpCode(200)
  @UseGuards(PosseEmpresaGuard)
  async me(@Req() req: RequisicaoComToken) {
    if (!req.usuarioId) return null; // sem token → modo demo
    const sessao = await this.service.me(req.usuarioId);
    if (!sessao) return null;
    return sessao;
  }
}
