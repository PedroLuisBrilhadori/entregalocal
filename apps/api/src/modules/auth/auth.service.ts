import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Empresa } from '../../database/entities/empresa.entity';
import { Usuario } from '../../database/entities/usuario.entity';
import type { LoginDto, RegistroDto, SessaoDto } from './dtos/auth.dto';

/** gera slug de loja: "Pão Quente LTDA" → "pao-quente" (+ sufixo se colidir) */
function slugDe(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 50) || 'loja';
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    @InjectRepository(Empresa)
    private readonly empresas: Repository<Empresa>,
    private readonly jwt: JwtService,
  ) {}

  /** Cadastro self-service: cria a loja + o usuário admin e já entra. */
  async registro(dto: RegistroDto): Promise<SessaoDto> {
    const existe = await this.usuarios.findOneBy({ email: dto.email });
    if (existe) throw new ConflictException('e-mail já cadastrado');

    // origem da loja = centro de Cravinhos (editável no cadastro depois)
    const empresa = await this.empresas.save(
      this.empresas.create({
        nome: dto.empresaNome,
        slug: await this.slugUnico(dto.empresaNome),
        lat: -21.3403,
        lon: -47.7292,
      }),
    );
    const usuario = await this.usuarios.save(
      this.usuarios.create({
        empresaId: empresa.id,
        nome: dto.nome,
        email: dto.email,
        senhaHash: await bcrypt.hash(dto.senha, 10),
        papel: 'admin',
      }),
    );
    return this.sessao(usuario, empresa);
  }

  async login(dto: LoginDto): Promise<SessaoDto> {
    const usuario = await this.usuarios.findOneBy({ email: dto.email });
    // hash fake no fail — não vaza quais e-mails existem pelo tempo
    const ok = usuario
      ? await bcrypt.compare(dto.senha, usuario.senhaHash)
      : await bcrypt.compare(dto.senha, '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinu');
    if (!usuario || !ok) throw new UnauthorizedException('e-mail ou senha inválidos');
    const empresa = await this.empresas.findOneBy({ id: usuario.empresaId });
    if (!empresa) throw new UnauthorizedException('empresa do usuário não encontrada');
    return this.sessao(usuario, empresa);
  }

  async me(usuarioId: string): Promise<SessaoDto | null> {
    const usuario = await this.usuarios.findOneBy({ id: usuarioId });
    if (!usuario) return null;
    const empresa = await this.empresas.findOneBy({ id: usuario.empresaId });
    if (!empresa) return null;
    // re-emite token (mantém sessão viva enquanto usado)
    return this.sessao(usuario, empresa);
  }

  private sessao(usuario: Usuario, empresa: Empresa): SessaoDto {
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

  private async slugUnico(nome: string): Promise<string> {
    const base = slugDe(nome);
    let slug = base;
    for (let i = 2; i < 50; i++) {
      if (!(await this.empresas.findOneBy({ slug }))) return slug;
      slug = `${base}-${i}`;
    }
    return `${base}-${Date.now()}`;
  }
}
