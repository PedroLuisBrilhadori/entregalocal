import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { Repository } from 'typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';

export interface RequestWithCompany extends Request {
  /** populated by the guard from the validated X-API-Key */
  companyId?: string;
  /** ID of the key used (routing API usage tracking) */
  apiKeyId?: string;
}

/**
 * Guard for /integrations/v1/* routes: validates X-API-Key (sha256 lookup),
 * resolves the tenant (companyId), and records last usage.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    @InjectRepository(ApiKey)
    private readonly repo: Repository<ApiKey>,
  ) {}

  static hash(key: string): string {
    return createHash('sha256').update(key).digest('hex');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithCompany>();
    const raw = req.header('x-api-key');
    if (!raw) throw new UnauthorizedException('X-API-Key missing');

    const apiKey = await this.repo.findOneBy({
      keyHash: ApiKeyGuard.hash(raw),
      active: true,
    });
    if (!apiKey) throw new UnauthorizedException('invalid or revoked key');

    req.companyId = apiKey.companyId;
    req.apiKeyId = apiKey.id;
    // last usage fire-and-forget — does not delay partner response
    void this.repo
      .update({ id: apiKey.id }, { lastUsedAt: new Date() })
      .catch(() => undefined);
    return true;
  }
}
