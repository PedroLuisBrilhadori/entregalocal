import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Company } from '../../database/entities/company.entity';
import { User } from '../../database/entities/user.entity';
import type { SessionDto } from './dtos/auth.dto';

/**
 * SSO via Authentik (OIDC Authorization Code). The provider owns the
 * identity; the API merely exchanges the code, resolves the user (first login
 * creates store + admin automatically — friction-free pilot onboarding) and
 * issues its own SESSION JWT (30d) reused by CompanyOwnershipGuard.
 *
 * Config (.env): AUTHENTIK_ISSUER (provider base in Authentik, e.g.:
 * https://sso.example.com/application/o/entregalocal), AUTHENTIK_CLIENT_ID,
 * AUTHENTIK_CLIENT_SECRET, WEB_URL (dashboard), public API_URL (redirect_uri).
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** in-memory discovery (TTL 1h) and pending CSRF states (TTL 10 min) */
  private discovery?: { expiresAt: number; doc?: DiscoveryDoc };
  private readonly states = new Map<string, number>();

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(Company)
    private readonly companies: Repository<Company>,
    private readonly jwt: JwtService,
  ) {}

  get isConfigured(): boolean {
    return Boolean(
      process.env.AUTHENTIK_ISSUER && process.env.AUTHENTIK_CLIENT_ID,
    );
  }

  /** SSRF-guard: issuer can only be http(s) — admin config, but validates */
  private get isValidIssuer(): boolean {
    return /^https?:\/\//.test(process.env.AUTHENTIK_ISSUER ?? '');
  }

  private get webUrl(): string {
    return process.env.WEB_URL ?? 'http://localhost:5173';
  }

  private get apiUrl(): string {
    return process.env.API_URL ?? 'http://localhost:3000';
  }

  /** Authorization URL (302 from controller) — creates anti-CSRF state */
  async loginUrl(): Promise<string> {
    const doc = await this.discoveryDoc();
    const state = crypto.randomUUID();
    this.states.set(state, Date.now() + 10 * 60 * 1000);
    this.cleanStates();
    const redirectUri = `${this.apiUrl}/auth/sso/callback`;
    const q = new URLSearchParams({
      client_id: process.env.AUTHENTIK_CLIENT_ID!,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
    });
    return `${doc.authorization_endpoint}?${q}`;
  }

  /**
   * Exchanges the code, confirms identity in userinfo and returns the final
   * dashboard URL with the session token (or with an error).
   */
  async callback(code: string, state: string): Promise<string> {
    if (!this.states.delete(state)) {
      return `${this.webUrl}/auth-callback?error=${encodeURIComponent('login session expired — try again')}`;
    }
    try {
      const doc = await this.discoveryDoc();
      const tokenResp = (await fetch(doc.token_endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: process.env.AUTHENTIK_CLIENT_ID!,
          client_secret: process.env.AUTHENTIK_CLIENT_SECRET ?? '',
          redirect_uri: `${this.apiUrl}/auth/sso/callback`,
        }),
        signal: AbortSignal.timeout(8000),
      }).then((r) => r.json())) as { access_token?: string; error?: string };

      if (!tokenResp.access_token) {
        throw new Error(`token exchange failed (${tokenResp.error ?? '?'})`);
      }
      const info = (await fetch(doc.userinfo_endpoint, {
        headers: { Authorization: `Bearer ${tokenResp.access_token}` },
        signal: AbortSignal.timeout(8000),
      }).then((r) => {
        if (!r.ok) throw new Error(`userinfo HTTP ${r.status}`);
        return r.json() as Promise<{
          sub: string;
          email?: string;
          name?: string;
          preferred_username?: string;
        }>;
      })) as {
        sub: string;
        email: string;
        name?: string;
        preferred_username?: string;
      };

      const session = await this.resolveUser({
        sub: info.sub,
        email: info.email?.toLowerCase() ?? `${info.sub}@sso.local`,
        name: info.name ?? info.preferred_username ?? 'SSO User',
        storeNickname: info.preferred_username,
      });
      return `${this.webUrl}/auth-callback?token=${session.token}`;
    } catch (e) {
      this.logger.warn(`SSO callback failed: ${String(e)}`);
      return `${this.webUrl}/auth-callback?error=${encodeURIComponent('could not complete login (SSO)')}`;
    }
  }

  async me(userId: string): Promise<SessionDto | null> {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) return null;
    const company = await this.companies.findOneBy({ id: user.companyId });
    if (!company) return null;
    return this.buildSession(user, company);
  }

  /**
   * First login creates the store (automatic pilot onboarding) originating
   * at the center of Cravinhos; subsequent logins reuse the user's company.
   */
  private async resolveUser(info: {
    sub: string;
    email: string;
    name: string;
    storeNickname?: string;
  }): Promise<SessionDto> {
    let user = await this.users.findOneBy({ email: info.email });
    if (!user) {
      const slugBase = this.slugFrom(
        info.storeNickname ?? info.email.split('@')[0],
      );
      let slug = slugBase;
      for (let i = 2; i < 50; i++) {
        if (!(await this.companies.findOneBy({ slug }))) break;
        slug = `${slugBase}-${i}`;
      }
      const company = await this.companies.save(
        this.companies.create({
          name: info.storeNickname ?? info.name,
          slug,
          lat: -21.3403,
          lon: -47.7292,
        }),
      );
      user = await this.users.save(
        this.users.create({
          companyId: company.id,
          name: info.name,
          email: info.email,
          passwordHash: '(sso)', // authentication is handled by provider; field becomes obsolete
          providerSub: info.sub,
          role: 'admin',
        }),
      );
    } else if (!user.providerSub) {
      user.providerSub = info.sub;
      await this.users.save(user);
    }
    const company = await this.companies.findOneBy({ id: user.companyId });
    if (!company) throw new UnauthorizedException('user company not found');
    return this.buildSession(user, company);
  }

  private buildSession(user: User, company: Company): SessionDto {
    const token = this.jwt.sign({
      sub: user.id,
      companyId: company.id,
      role: user.role,
    });
    return {
      token,
      user: { id: user.id, name: user.name, email: user.email },
      company: { id: company.id, name: company.name, slug: company.slug },
    };
  }

  private async discoveryDoc(): Promise<DiscoveryDoc> {
    if (!this.isConfigured || !this.isValidIssuer) {
      throw new UnauthorizedException('SSO not configured (AUTHENTIK_*)');
    }
    const now = Date.now();
    if (this.discovery && this.discovery.expiresAt > now && this.discovery.doc) {
      return this.discovery.doc;
    }
    const issuer = process.env.AUTHENTIK_ISSUER!.replace(/\/$/, '');
    const doc = (await fetch(`${issuer}/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(8000),
    }).then((r) => {
      if (!r.ok) throw new Error(`discovery HTTP ${r.status}`);
      return r.json() as Promise<DiscoveryDoc>;
    })) as DiscoveryDoc;
    this.discovery = { expiresAt: now + 60 * 60 * 1000, doc };
    return doc;
  }

  private cleanStates(): void {
    const now = Date.now();
    for (const [s, expiresAt] of this.states) {
      if (expiresAt < now) this.states.delete(s);
    }
  }

  private slugFrom(name: string): string {
    return (
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 50) || 'store'
    );
  }
}

interface DiscoveryDoc {
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
}
