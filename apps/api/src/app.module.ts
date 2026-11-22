import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmpresasModule } from './modules/empresas/empresas.module';
import { PedidosModule } from './modules/pedidos/pedidos.module';
import { EntregadoresModule } from './modules/entregadores/entregadores.module';
import { TelemetriaModule } from './modules/telemetria/telemetria.module';
import { RoteirizacaoModule } from './modules/roteirizacao/roteirizacao.module';
import { GeocodingModule } from './modules/geocoding/geocoding.module';
import { IntegracoesModule } from './modules/integracoes/integracoes.module';
import { PublicoModule } from './modules/publico/publico.module';
import { DespachoModule } from './modules/despacho/despacho.module';
import { ApiRotasModule } from './modules/api-rotas/api-rotas.module';
import { AuthModule } from './modules/auth/auth.module';
import { CapturaModule } from './modules/captura/captura.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.getOrThrow<string>('DATABASE_URL'),
        entities: [__dirname + '/database/entities/*.entity{.ts,.js}'],
        migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
        synchronize: false, // migrations sempre (regra do repo)
        logging: config.get('NODE_ENV') === 'development',
      }),
    }),
    EmpresasModule,
    PedidosModule,
    EntregadoresModule,
    TelemetriaModule,
    RoteirizacaoModule,
    GeocodingModule,
    IntegracoesModule,
    PublicoModule,
    DespachoModule,
    ApiRotasModule,
    AuthModule,
    CapturaModule,
  ],
})
export class AppModule {}
