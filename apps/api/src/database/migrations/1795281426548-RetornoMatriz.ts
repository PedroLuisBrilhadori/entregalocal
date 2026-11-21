import { MigrationInterface, QueryRunner } from "typeorm";

export class RetornoMatriz1795281426548 implements MigrationInterface {
    name = 'RetornoMatriz1795281426548'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rotas" ADD "retornoMin" smallint`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD "prontoEm" TIMESTAMP WITH TIME ZONE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN "prontoEm"`);
        await queryRunner.query(`ALTER TABLE "rotas" DROP COLUMN "retornoMin"`);
    }

}
