import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Company } from '../../database/entities/company.entity';
import { User } from '../../database/entities/user.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CompanyOwnershipGuard } from './company-ownership.guard';

@Global() // CompanyOwnershipGuard uses JwtModule on any route that applies it
@Module({
  imports: [
    TypeOrmModule.forFeature([User, Company]),
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: process.env.JWT_SECRET ?? 'entregalocal-dev-secret',
        signOptions: { expiresIn: '30d' }, // pilot: long session, no refresh
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, CompanyOwnershipGuard],
  // Exported JwtModule: guards applied in other modules inject JwtService
  exports: [CompanyOwnershipGuard, JwtModule],
})
export class AuthModule {}
