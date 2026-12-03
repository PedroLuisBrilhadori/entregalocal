import { MigrationInterface, QueryRunner } from 'typeorm';

export class ReturnToDepot1795281426548 implements MigrationInterface {
  name = 'ReturnToDepot1795281426548';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "routes" ADD "returnMin" smallint`);
    await queryRunner.query(
      `ALTER TABLE "orders" ADD "readyAt" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "readyAt"`);
    await queryRunner.query(`ALTER TABLE "routes" DROP COLUMN "returnMin"`);
  }
}
