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
 * Optional SESSION Guard + tenant ownership on endpoints
 * `/empresas/:empresaId/...`:
 *
 * - WITHOUT Authorization → demo mode (demo company) — pilot transition;
 *   integrations continue with their own X-API-Key.
 * - WITH Authorization → validates JWT; if the route has :empresaId and it differs
 *   from the token → 403 (store doesn't see store).
 */
@Injectable()
export class PosseEmpresaGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      RequisicaoComToken & { params?: Record<string, string>; body?: { empresaId?: string } }
    >();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return true; // demo mode

    let payload: { sub?: string; empresaId?: string };
    try {
      payload = this.jwt.verify(header.slice(7));
    } catch {
      throw new UnauthorizedException('invalid or expired session');
    }
    req.usuarioId = payload.sub;
    req.tokenEmpresaId = payload.empresaId;

    // ownership in PATH (/empresas/:empresaId/...) and BODY (plan, batch,
    // dispatch — empresaId comes in the body, not the route)
    const empresaRota = req.params?.empresaId;
    const empresaBody = req.body?.empresaId;
    for (const alvo of [empresaRota, empresaBody]) {
      if (alvo && payload.empresaId && alvo !== payload.empresaId) {
        throw new ForbiddenException('resource from another company');
      }
    }
    return true;
  }
}
