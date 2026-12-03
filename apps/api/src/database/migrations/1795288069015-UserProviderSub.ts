import { MigrationInterface, QueryRunner } from 'typeorm';

export class UserProviderSub1795288069015 implements MigrationInterface {
  name = 'UserProviderSub1795288069015';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "providerSub" character varying(100)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "providerSub"`);
  }
}
