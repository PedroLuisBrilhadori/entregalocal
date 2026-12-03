import { MigrationInterface, QueryRunner } from 'typeorm';

export class ApiKeysTotalUses1795282544730 implements MigrationInterface {
  name = 'ApiKeysTotalUses1795282544730';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "api_keys" ADD "totalUses" bigint NOT NULL DEFAULT '0'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "api_keys" DROP COLUMN "totalUses"`);
  }
}
