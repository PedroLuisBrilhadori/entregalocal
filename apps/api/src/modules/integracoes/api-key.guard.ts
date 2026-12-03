import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from '../../database/entities/api-key.entity';

export interface RequisicaoComEmpresa extends Request {
  /** populated by the guard from the validated X-API-Key */
  empresaId?: string;
  /** ID of the key used (routing API usage tracking) */
  apiKeyId?: string;
}

/**
 * Guard for /integracoes/v1/* routes: validates X-API-Key (sha256 lookup),
 * resolves the tenant (empresaId), and records last usage.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    @InjectRepository(ApiKey)
    private readonly repo: Repository<ApiKey>,
  ) {}

  static hash(chave: string): string {
    return createHash('sha256').update(chave).digest('hex');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequisicaoComEmpresa>();
    const bruta = req.header('x-api-key');
    if (!bruta) throw new UnauthorizedException('X-API-Key missing');

    const chave = await this.repo.findOneBy({
      chaveHash: ApiKeyGuard.hash(bruta),
      ativo: true,
    });
    if (!chave) throw new UnauthorizedException('invalid or revoked key');

    req.empresaId = chave.empresaId;
    req.apiKeyId = chave.id;
    // last usage fire-and-forget — does not delay partner response
    void this.repo.update({ id: chave.id }, { ultimoUsoEm: new Date() }).catch(() => undefined);
    return true;
  }
}
