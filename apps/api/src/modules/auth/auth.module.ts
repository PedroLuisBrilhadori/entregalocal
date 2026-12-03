import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Empresa } from '../../database/entities/empresa.entity';
import { Usuario } from '../../database/entities/usuario.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PosseEmpresaGuard } from './posse-empresa.guard';

@Global() // PosseEmpresaGuard uses JwtModule on any route that applies it
@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario, Empresa]),
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: process.env.JWT_SECRET ?? 'entregalocal-dev-secret',
        signOptions: { expiresIn: '30d' }, // pilot: long session, no refresh
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, PosseEmpresaGuard],
  // Exported JwtModule: guards applied in other modules inject JwtService
  exports: [PosseEmpresaGuard, JwtModule],
})
export class AuthModule {}
