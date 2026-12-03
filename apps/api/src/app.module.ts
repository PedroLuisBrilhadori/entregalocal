import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './modules/auth/auth.module';
import { CaptureModule } from './modules/capture/capture.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { CouriersModule } from './modules/couriers/couriers.module';
import { DispatchModule } from './modules/dispatch/dispatch.module';
import { GeocodingModule } from './modules/geocoding/geocoding.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PublicModule } from './modules/public/public.module';
import { RoutesApiModule } from './modules/routes-api/routes-api.module';
import { RoutingModule } from './modules/routing/routing.module';
import { TelemetryModule } from './modules/telemetry/telemetry.module';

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
        synchronize: false, // migrations always (repo rule)
        logging: config.get('NODE_ENV') === 'development',
      }),
    }),
    CompaniesModule,
    OrdersModule,
    CouriersModule,
    TelemetryModule,
    RoutingModule,
    GeocodingModule,
    IntegrationsModule,
    PublicModule,
    DispatchModule,
    RoutesApiModule,
    AuthModule,
    CaptureModule,
  ],
})
export class AppModule {}
