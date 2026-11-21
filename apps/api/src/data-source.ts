import 'reflect-metadata';
import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';

// CLI de migrations (tsx node_modules/typeorm/cli.js -d src/data-source.ts)
dotenv.config();

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL ?? 'postgres://entregalocal:entregalocal@localhost:5436/entregalocal',
  entities: [__dirname + '/database/entities/*.entity{.ts,.js}'],
  migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
  synchronize: false,
});
