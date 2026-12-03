import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegistroDto {
  /** STORE name (becomes the company) */
  @IsString()
  @MaxLength(120)
  empresaNome!: string;

  /** person's name (owner/operator) */
  @IsString()
  @MaxLength(120)
  nome!: string;

  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  senha!: string;
}

export class LoginDto {
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  senha!: string;
}

export interface SessaoDto {
  token: string;
  usuario: { id: string; nome: string; email: string };
  empresa: { id: string; nome: string; slug: string };
}
