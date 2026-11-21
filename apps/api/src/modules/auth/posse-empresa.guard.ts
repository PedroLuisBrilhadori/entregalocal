import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

export interface RequisicaoComToken extends Request {
  usuarioId?: string;
  /** empresa do token — dono do recurso */
  tokenEmpresaId?: string;
}

/**
 * Guard de SESSÃO opcional + posse de tenant nos endpoints
 * `/empresas/:empresaId/...`:
 *
 * - SEM Authorization → modo demonstração (empresa demo) — transição do
 *   piloto; integrações continuam com X-API-Key própria.
 * - COM Authorization → valida JWT; se a rota tem :empresaId e ele difere
 *   do token → 403 (loja não vê loja).
 */
@Injectable()
export class PosseEmpresaGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      RequisicaoComToken & { params?: Record<string, string>; body?: { empresaId?: string } }
    >();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return true; // modo demo

    let payload: { sub?: string; empresaId?: string };
    try {
      payload = this.jwt.verify(header.slice(7));
    } catch {
      throw new UnauthorizedException('sessão inválida ou expirada');
    }
    req.usuarioId = payload.sub;
    req.tokenEmpresaId = payload.empresaId;

    // posse no PATH (/empresas/:empresaId/...) e no BODY (planejar, lote,
    // despacho — empresaId vem no corpo, não na rota)
    const empresaRota = req.params?.empresaId;
    const empresaBody = req.body?.empresaId;
    for (const alvo of [empresaRota, empresaBody]) {
      if (alvo && payload.empresaId && alvo !== payload.empresaId) {
        throw new ForbiddenException('recurso de outra empresa');
      }
    }
    return true;
  }
}
