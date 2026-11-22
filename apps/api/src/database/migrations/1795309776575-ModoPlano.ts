import { MigrationInterface, QueryRunner } from "typeorm";

export class ModoPlano1795309776575 implements MigrationInterface {
    name = 'ModoPlano1795309776575'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."empresas_modo_enum" AS ENUM('loja', 'motorista')`);
        await queryRunner.query(`ALTER TABLE "empresas" ADD "modo" "public"."empresas_modo_enum" NOT NULL DEFAULT 'loja'`);
        await queryRunner.query(`CREATE TYPE "public"."empresas_planotipo_enum" AS ENUM('teste', 'diario', 'semanal', 'mensal')`);
        await queryRunner.query(`ALTER TABLE "empresas" ADD "planoTipo" "public"."empresas_planotipo_enum" NOT NULL DEFAULT 'teste'`);
        await queryRunner.query(`ALTER TABLE "empresas" ADD "planoValidoAte" TIMESTAMP WITH TIME ZONE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "empresas" DROP COLUMN "planoValidoAte"`);
        await queryRunner.query(`ALTER TABLE "empresas" DROP COLUMN "planoTipo"`);
        await queryRunner.query(`DROP TYPE "public"."empresas_planotipo_enum"`);
        await queryRunner.query(`ALTER TABLE "empresas" DROP COLUMN "modo"`);
        await queryRunner.query(`DROP TYPE "public"."empresas_modo_enum"`);
    }

}
