import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  /** STORE name (becomes the company) */
  @IsString()
  @MaxLength(120)
  companyName!: string;

  /** person's name (owner/operator) */
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}

export class LoginDto {
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}

export interface SessionDto {
  token: string;
  user: { id: string; name: string; email: string };
  company: { id: string; name: string; slug: string };
}
