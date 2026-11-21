import { MigrationInterface, QueryRunner } from "typeorm";

export class Usuarios1795287757860 implements MigrationInterface {
    name = 'Usuarios1795287757860'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "usuarios" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "empresaId" uuid NOT NULL, "nome" character varying(120) NOT NULL, "email" character varying(160) NOT NULL, "senhaHash" character varying(100) NOT NULL, "papel" character varying(20) NOT NULL DEFAULT 'admin', "ativo" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_d7281c63c176e152e4c531594a8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_446adfc18b35418aac32ae0b7b" ON "usuarios" ("email") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_446adfc18b35418aac32ae0b7b"`);
        await queryRunner.query(`DROP TABLE "usuarios"`);
    }

}
