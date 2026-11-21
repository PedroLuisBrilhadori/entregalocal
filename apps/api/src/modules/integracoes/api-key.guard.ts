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
  /** preenchido pelo guard a partir da X-API-Key validada */
  empresaId?: string;
  /** id da chave usada (contagem de uso da API de rotas) */
  apiKeyId?: string;
}

/**
 * Guard das rotas /integracoes/v1/*: valida X-API-Key (sha256 lookup),
 * resolve o tenant (empresaId) e registra o último uso.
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
    if (!bruta) throw new UnauthorizedException('X-API-Key ausente');

    const chave = await this.repo.findOneBy({
      chaveHash: ApiKeyGuard.hash(bruta),
      ativo: true,
    });
    if (!chave) throw new UnauthorizedException('chave inválida ou revogada');

    req.empresaId = chave.empresaId;
    req.apiKeyId = chave.id;
    // último uso fire-and-forget — não atrasa a resposta do parceiro
    void this.repo.update({ id: chave.id }, { ultimoUsoEm: new Date() }).catch(() => undefined);
    return true;
  }
}
