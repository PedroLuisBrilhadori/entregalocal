import {
  Controller,
  Get,
  HttpCode,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import {
  CompanyOwnershipGuard,
  type RequestWithToken,
} from './company-ownership.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly service: AuthService) {}

  /** initiates SSO login (Authentik/OIDC) — 302 to provider */
  @Get('sso/login')
  async login(@Res() res: Response) {
    const web = process.env.WEB_URL ?? 'http://localhost:5173';
    if (!this.service.isConfigured) {
      return res.redirect(
        302,
        `${web}/auth-callback?error=${encodeURIComponent('SSO not configured in this environment (AUTHENTIK_*)')}`,
      );
    }
    return res.redirect(302, await this.service.loginUrl());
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
  @UseGuards(CompanyOwnershipGuard)
  async me(@Req() req: RequestWithToken & Request) {
    if (!req.userId) return null; // no token → demo mode
    return (await this.service.me(req.userId)) ?? null;
  }
}
