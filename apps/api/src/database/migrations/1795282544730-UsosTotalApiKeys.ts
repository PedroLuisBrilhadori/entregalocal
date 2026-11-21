import { MigrationInterface, QueryRunner } from "typeorm";

export class UsosTotalApiKeys1795282544730 implements MigrationInterface {
    name = 'UsosTotalApiKeys1795282544730'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "api_keys" ADD "usosTotal" bigint NOT NULL DEFAULT '0'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "api_keys" DROP COLUMN "usosTotal"`);
    }

}
