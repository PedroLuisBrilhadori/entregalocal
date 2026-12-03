import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

export interface RequestWithToken extends Request {
  userId?: string;
  /** company from the token — resource owner */
  tokenCompanyId?: string;
}

/**
 * Optional SESSION Guard + tenant ownership on endpoints
 * `/companies/:companyId/...`:
 *
 * - WITHOUT Authorization → demo mode (demo company) — pilot transition;
 *   integrations continue with their own X-API-Key.
 * - WITH Authorization → validates JWT; if the route has :companyId and it differs
 *   from the token → 403 (store doesn't see another store).
 */
@Injectable()
export class CompanyOwnershipGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      RequestWithToken & {
        params?: Record<string, string>;
        body?: { companyId?: string };
      }
    >();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return true; // demo mode

    let payload: { sub?: string; companyId?: string };
    try {
      payload = this.jwt.verify(header.slice(7));
    } catch {
      throw new UnauthorizedException('invalid or expired session');
    }
    req.userId = payload.sub;
    req.tokenCompanyId = payload.companyId;

    // ownership in PATH (/companies/:companyId/...) and BODY (plan, batch,
    // dispatch — companyId comes in the body, not the route)
    const routeCompany = req.params?.companyId;
    const bodyCompany = req.body?.companyId;
    for (const target of [routeCompany, bodyCompany]) {
      if (target && payload.companyId && target !== payload.companyId) {
        throw new ForbiddenException('resource from another company');
      }
    }
    return true;
  }
}
