import { Controller, Get, HttpCode, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { PosseEmpresaGuard, type RequisicaoComToken } from './posse-empresa.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly service: AuthService) {}

  /** inicia o login SSO (Authentik/OIDC) — 302 para o provedor */
  @Get('sso/login')
  async login(@Res() res: Response) {
    const web = process.env.WEB_URL ?? 'http://localhost:5173';
    if (!this.service.configurado) {
      return res.redirect(
        302,
        `${web}/auth-callback?erro=${encodeURIComponent('SSO não configurado neste ambiente (AUTHENTIK_*)')}`,
      );
    }
    return res.redirect(302, await this.service.urlLogin());
  }

  /** retorno do Authentik: troca o code e manda o token pro dashboard */
  @Get('sso/callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ) {
    return res.redirect(302, await this.service.callback(code, state));
  }

  /** valida o token de sessão e devolve o usuário/empresa (carga do web) */
  @Get('me')
  @HttpCode(200)
  @UseGuards(PosseEmpresaGuard)
  async me(@Req() req: RequisicaoComToken & Request) {
    if (!req.usuarioId) return null; // sem token → modo demo
    return (await this.service.me(req.usuarioId)) ?? null;
  }
}
