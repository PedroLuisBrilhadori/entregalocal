import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Empresa } from '../../database/entities/empresa.entity';
import { Usuario } from '../../database/entities/usuario.entity';

/**
 * SSO via Authentik (OIDC Authorization Code). O provedor é o dono da
 * identidade; a API apenas troca o code, resolve o usuário (primeiro login
 * cria loja + admin automaticamente — onboarding sem fricção do piloto) e
 * emite um JWT de SESSÃO próprio (30d) reaproveitado pelo PosseEmpresaGuard.
 *
 * Config (.env): AUTHENTIK_ISSUER (base do provider no Authentik, ex.:
 * https://sso.exemplo.com/application/o/entregalocal), AUTHENTIK_CLIENT_ID,
 * AUTHENTIK_CLIENT_SECRET, WEB_URL (dashboard), API_URL pública (redirect_uri).
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** discovery em memória (TTL 1h) e states CSRF pendentes (TTL 10 min) */
  private discovery?: { expira: number; doc?: DiscoveryDoc };
  private readonly states = new Map<string, number>();

  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    @InjectRepository(Empresa)
    private readonly empresas: Repository<Empresa>,
    private readonly jwt: JwtService,
  ) {}

  get configurado(): boolean {
    return Boolean(
      process.env.AUTHENTIK_ISSUER && process.env.AUTHENTIK_CLIENT_ID,
    );
  }

  /** SSRF-guard: issuer só pode ser http(s) — config de admin, mas valida */
  private get issuerValido(): boolean {
    return /^https?:\/\//.test(process.env.AUTHENTIK_ISSUER ?? '');
  }

  private get webUrl(): string {
    return process.env.WEB_URL ?? 'http://localhost:5173';
  }

  private get apiUrl(): string {
    return process.env.API_URL ?? 'http://localhost:3000';
  }

  /** URL de autorização (302 do controller) — cria state anti-CSRF */
  async urlLogin(): Promise<string> {
    const doc = await this.discoveryDoc();
    const state = crypto.randomUUID();
    this.states.set(state, Date.now() + 10 * 60 * 1000);
    this.limparStates();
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
   * Troca o code, confirma a identidade no userinfo e devolve a URL final
   * do dashboard com o token de sessão (ou com erro).
   */
  async callback(code: string, state: string): Promise<string> {
    if (!this.states.delete(state)) {
      return `${this.webUrl}/auth-callback?erro=${encodeURIComponent('sessão de login expirada — tente de novo')}`;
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
        throw new Error(`token exchange falhou (${tokenResp.error ?? '?'})`);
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
      })) as { sub: string; email: string; name?: string; preferred_username?: string };

      const sessao = await this.resolverUsuario({
        sub: info.sub,
        email: info.email?.toLowerCase() ?? `${info.sub}@sso.local`,
        nome: info.name ?? info.preferred_username ?? 'Usuário SSO',
        apelidoLoja: info.preferred_username,
      });
      return `${this.webUrl}/auth-callback?token=${sessao.token}`;
    } catch (e) {
      this.logger.warn(`SSO callback falhou: ${String(e)}`);
      return `${this.webUrl}/auth-callback?erro=${encodeURIComponent('não foi possível concluir o login (SSO)')}`;
    }
  }

  async me(usuarioId: string) {
    const usuario = await this.usuarios.findOneBy({ id: usuarioId });
    if (!usuario) return null;
    const empresa = await this.empresas.findOneBy({ id: usuario.empresaId });
    if (!empresa) return null;
    return this.sessao(usuario, empresa);
  }

  /**
   * Primeiro login cria a loja (onboarding automático do piloto) com origem
   * no centro de Cravinhos; logins seguintes reutilizam a empresa do usuário.
   */
  private async resolverUsuario(info: {
    sub: string;
    email: string;
    nome: string;
    apelidoLoja?: string;
  }) {
    let usuario = await this.usuarios.findOneBy({ email: info.email });
    if (!usuario) {
      const slugBase = this.slugDe(info.apelidoLoja ?? info.email.split('@')[0]);
      let slug = slugBase;
      for (let i = 2; i < 50; i++) {
        if (!(await this.empresas.findOneBy({ slug }))) break;
        slug = `${slugBase}-${i}`;
      }
      const empresa = await this.empresas.save(
        this.empresas.create({
          nome: info.apelidoLoja ?? info.nome,
          slug,
          lat: -21.3403,
          lon: -47.7292,
        }),
      );
      usuario = await this.usuarios.save(
        this.usuarios.create({
          empresaId: empresa.id,
          nome: info.nome,
          email: info.email,
          senhaHash: '(sso)', // autenticação é do provedor; campo fica obsoleto
          providerSub: info.sub,
          papel: 'admin',
        }),
      );
    } else if (!usuario.providerSub) {
      usuario.providerSub = info.sub;
      await this.usuarios.save(usuario);
    }
    const empresa = await this.empresas.findOneBy({ id: usuario.empresaId });
    if (!empresa) throw new UnauthorizedException('empresa do usuário não encontrada');
    return this.sessao(usuario, empresa);
  }

  private sessao(usuario: Usuario, empresa: Empresa) {
    const token = this.jwt.sign({
      sub: usuario.id,
      empresaId: empresa.id,
      papel: usuario.papel,
    });
    return {
      token,
      usuario: { id: usuario.id, nome: usuario.nome, email: usuario.email },
      empresa: { id: empresa.id, nome: empresa.nome, slug: empresa.slug },
    };
  }

  private async discoveryDoc(): Promise<DiscoveryDoc> {
    if (!this.configurado || !this.issuerValido) {
      throw new UnauthorizedException('SSO não configurado (AUTHENTIK_*)');
    }
    const agora = Date.now();
    if (this.discovery && this.discovery.expira > agora && this.discovery.doc) {
      return this.discovery.doc;
    }
    const issuer = process.env.AUTHENTIK_ISSUER!.replace(/\/$/, '');
    const doc = (await fetch(`${issuer}/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(8000),
    }).then((r) => {
      if (!r.ok) throw new Error(`discovery HTTP ${r.status}`);
      return r.json() as Promise<DiscoveryDoc>;
    })) as DiscoveryDoc;
    this.discovery = { expira: agora + 60 * 60 * 1000, doc };
    return doc;
  }

  private limparStates(): void {
    const agora = Date.now();
    for (const [s, expira] of this.states) {
      if (expira < agora) this.states.delete(s);
    }
  }

  private slugDe(nome: string): string {
    return (
      nome
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 50) || 'loja'
    );
  }
}

interface DiscoveryDoc {
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
}
