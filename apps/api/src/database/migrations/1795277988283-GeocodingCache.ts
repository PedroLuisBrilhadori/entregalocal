import { MigrationInterface, QueryRunner } from 'typeorm';

export class GeocodingCache1795277988283 implements MigrationInterface {
  name = 'GeocodingCache1795277988283';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "geocoding_cache" ("query" character varying(200) NOT NULL, "results" jsonb NOT NULL, "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_4a83412408b370c10c4ac940178" PRIMARY KEY ("query"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8176f600801b954d916b0fa6aa" ON "geocoding_cache" ("updatedAt") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8176f600801b954d916b0fa6aa"`,
    );
    await queryRunner.query(`DROP TABLE "geocoding_cache"`);
  }
}
