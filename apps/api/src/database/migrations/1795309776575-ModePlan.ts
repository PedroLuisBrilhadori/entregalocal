import { MigrationInterface, QueryRunner } from 'typeorm';

export class ModePlan1795309776575 implements MigrationInterface {
  name = 'ModePlan1795309776575';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."companies_mode_enum" AS ENUM('store', 'driver')`,
    );
    await queryRunner.query(
      `ALTER TABLE "companies" ADD "mode" "public"."companies_mode_enum" NOT NULL DEFAULT 'store'`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."companies_plantype_enum" AS ENUM('trial', 'daily', 'weekly', 'monthly')`,
    );
    await queryRunner.query(
      `ALTER TABLE "companies" ADD "planType" "public"."companies_plantype_enum" NOT NULL DEFAULT 'trial'`,
    );
    await queryRunner.query(
      `ALTER TABLE "companies" ADD "planValidUntil" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "companies" DROP COLUMN "planValidUntil"`,
    );
    await queryRunner.query(`ALTER TABLE "companies" DROP COLUMN "planType"`);
    await queryRunner.query(`DROP TYPE "public"."companies_plantype_enum"`);
    await queryRunner.query(`ALTER TABLE "companies" DROP COLUMN "mode"`);
    await queryRunner.query(`DROP TYPE "public"."companies_mode_enum"`);
  }
}
