import { MigrationInterface, QueryRunner } from "typeorm";

export class UsuarioProviderSub1795288069015 implements MigrationInterface {
    name = 'UsuarioProviderSub1795288069015'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "usuarios" ADD "providerSub" character varying(100)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "usuarios" DROP COLUMN "providerSub"`);
    }

}
