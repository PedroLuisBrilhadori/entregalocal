import { Controller, Get, HttpCode, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { PosseEmpresaGuard, type RequisicaoComToken } from './posse-empresa.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly service: AuthService) {}

  /** initiates SSO login (Authentik/OIDC) — 302 to provider */
  @Get('sso/login')
  async login(@Res() res: Response) {
    const web = process.env.WEB_URL ?? 'http://localhost:5173';
    if (!this.service.configurado) {
      return res.redirect(
        302,
        `${web}/auth-callback?erro=${encodeURIComponent('SSO not configured in this environment (AUTHENTIK_*)')}`,
      );
    }
    return res.redirect(302, await this.service.urlLogin());
  }

  /** Authentik callback: exchanges code and sends token to dashboard */
  @Get('sso/callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ) {
    return res.redirect(302, await this.service.callback(code, state));
  }

  /** validates session token and returns user/company (web bootstrap) */
  @Get('me')
  @HttpCode(200)
  @UseGuards(PosseEmpresaGuard)
  async me(@Req() req: RequisicaoComToken & Request) {
    if (!req.usuarioId) return null; // sem token → modo demo
    return (await this.service.me(req.usuarioId)) ?? null;
  }
}
