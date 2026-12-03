import { MigrationInterface, QueryRunner } from 'typeorm';

export class ApiKeys1795279312267 implements MigrationInterface {
  name = 'ApiKeys1795279312267';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "api_keys" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "companyId" uuid NOT NULL, "prefix" character varying(12) NOT NULL, "keyHash" character varying(64) NOT NULL, "name" character varying(60) NOT NULL, "active" boolean NOT NULL DEFAULT true, "lastUsedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5c8a79801b44bd27b79228e1dad" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_79b8933dc3093da45306f23b62" ON "api_keys" ("keyHash") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_79b8933dc3093da45306f23b62"`,
    );
    await queryRunner.query(`DROP TABLE "api_keys"`);
  }
}
