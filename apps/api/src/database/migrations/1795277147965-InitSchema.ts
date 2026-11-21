import { MigrationInterface, QueryRunner } from "typeorm";

export class InitSchema1795277147965 implements MigrationInterface {
    name = 'InitSchema1795277147965'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "tempo_arestas" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "arestaId" character varying(64) NOT NULL, "faixaHoraria" character varying(24) NOT NULL, "tempoMedioS" integer NOT NULL, "amostras" integer NOT NULL DEFAULT '0', "atualizadoEm" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_0b53f6a56d51be82edb9233dee3" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_a919940e7cd88117c96c7c52ea" ON "tempo_arestas" ("arestaId", "faixaHoraria") `);
        await queryRunner.query(`CREATE TABLE "telemetria_pontos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "entregadorId" uuid NOT NULL, "rotaId" uuid, "lat" double precision NOT NULL, "lon" double precision NOT NULL, "velocidadeKmh" real, "nivelBateria" real, "precisaoM" real, "estado" character varying(16), "capturadoEm" TIMESTAMP WITH TIME ZONE NOT NULL, "recebidoEm" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_24b19cf690610090ab6e1509efd" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_d0bada20eeac4f85e2d694542e" ON "telemetria_pontos" ("entregadorId", "capturadoEm") `);
        await queryRunner.query(`CREATE TYPE "public"."rotas_status_enum" AS ENUM('planejada', 'em_andamento', 'concluida')`);
        await queryRunner.query(`CREATE TABLE "rotas" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "empresaId" uuid NOT NULL, "entregadorId" uuid NOT NULL, "data" date NOT NULL, "status" "public"."rotas_status_enum" NOT NULL DEFAULT 'planejada', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_c08dde637b0c37c7e5291c6b5ad" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_f0a42f47d5fe18d2518d61f1a6" ON "rotas" ("empresaId", "data") `);
        await queryRunner.query(`CREATE TYPE "public"."rota_paradas_status_enum" AS ENUM('pendente', 'em_rota', 'chegou', 'entregue', 'falhou')`);
        await queryRunner.query(`CREATE TABLE "rota_paradas" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "rotaId" uuid NOT NULL, "pedidoId" uuid NOT NULL, "ordem" smallint NOT NULL, "etaMin" smallint, "status" "public"."rota_paradas_status_enum" NOT NULL DEFAULT 'pendente', CONSTRAINT "PK_3b1f9a9d704aa80a29fd7071948" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_6bc9d24ca157f9315b01e7aca3" ON "rota_paradas" ("rotaId", "ordem") `);
        await queryRunner.query(`CREATE TYPE "public"."pedidos_status_enum" AS ENUM('criado', 'atribuido', 'coletado', 'a_caminho', 'entregue', 'falhou')`);
        await queryRunner.query(`CREATE TABLE "pedidos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "empresaId" uuid NOT NULL, "clienteNome" character varying(120) NOT NULL, "clienteTelefone" character varying(20) NOT NULL, "enderecoTexto" character varying(200) NOT NULL, "lat" double precision, "lon" double precision, "valorCobrar" numeric(10,2), "obs" text, "status" "public"."pedidos_status_enum" NOT NULL DEFAULT 'criado', "rotaId" uuid, "entregadorId" uuid, "entregarAte" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ebb5680ed29a24efdc586846725" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_3fc3f1a23340fd0d6463b06cea" ON "pedidos" ("empresaId", "createdAt") `);
        await queryRunner.query(`CREATE INDEX "IDX_ef9437e4aa012c424b361d679c" ON "pedidos" ("empresaId", "status") `);
        await queryRunner.query(`CREATE TYPE "public"."evento_entregas_tipo_enum" AS ENUM('criado', 'atribuido', 'coletado', 'a_caminho', 'chegou', 'entregue', 'falhou')`);
        await queryRunner.query(`CREATE TABLE "evento_entregas" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "pedidoId" uuid NOT NULL, "tipo" "public"."evento_entregas_tipo_enum" NOT NULL, "em" TIMESTAMP WITH TIME ZONE NOT NULL, "lat" double precision, "lon" double precision, "payload" jsonb, CONSTRAINT "PK_91f1a9e330c7dd43ade677b99c2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_bfd54912f60a438471c6ae4f05" ON "evento_entregas" ("pedidoId", "em") `);
        await queryRunner.query(`CREATE TYPE "public"."entregadores_veiculo_enum" AS ENUM('moto', 'bicicleta', 'carro')`);
        await queryRunner.query(`CREATE TYPE "public"."entregadores_status_enum" AS ENUM('offline', 'disponivel', 'em_rota')`);
        await queryRunner.query(`CREATE TABLE "entregadores" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "empresaId" uuid NOT NULL, "nome" character varying(120) NOT NULL, "telefone" character varying(20) NOT NULL, "veiculo" "public"."entregadores_veiculo_enum" NOT NULL DEFAULT 'moto', "status" "public"."entregadores_status_enum" NOT NULL DEFAULT 'offline', "consentimentoLocalizacao" boolean NOT NULL DEFAULT false, "consentidoEm" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_812545842bfa52f5dae0d9f7ac1" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_a6a60ec4e2eef7f6fc72bc6466" ON "entregadores" ("empresaId") `);
        await queryRunner.query(`CREATE TABLE "empresas" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "nome" character varying(120) NOT NULL, "slug" character varying(60) NOT NULL, "cnpj" character varying(20), "telefone" character varying(20), "lat" double precision, "lon" double precision, "ativo" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ce7b122b37c6499bfd6520873e1" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_b358e930f7a4be79beb05c2cf8" ON "empresas" ("slug") `);
        await queryRunner.query(`ALTER TABLE "telemetria_pontos" ADD CONSTRAINT "FK_1a793c86be2fd9314ddaf4f9fca" FOREIGN KEY ("entregadorId") REFERENCES "entregadores"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "rotas" ADD CONSTRAINT "FK_931365f8ca9f52dd052c17ee3ec" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "rotas" ADD CONSTRAINT "FK_0129a9612c80d4c5bacc626f5b3" FOREIGN KEY ("entregadorId") REFERENCES "entregadores"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "rota_paradas" ADD CONSTRAINT "FK_f0a9da00eb68253f8c0331f8a05" FOREIGN KEY ("rotaId") REFERENCES "rotas"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "rota_paradas" ADD CONSTRAINT "FK_38a0cd5e85655de8c48f8e9e42e" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_7132d1f3c6f57e044fef8426e5c" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "evento_entregas" ADD CONSTRAINT "FK_436cd106e3cc256743888ad4370" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "evento_entregas" DROP CONSTRAINT "FK_436cd106e3cc256743888ad4370"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_7132d1f3c6f57e044fef8426e5c"`);
        await queryRunner.query(`ALTER TABLE "rota_paradas" DROP CONSTRAINT "FK_38a0cd5e85655de8c48f8e9e42e"`);
        await queryRunner.query(`ALTER TABLE "rota_paradas" DROP CONSTRAINT "FK_f0a9da00eb68253f8c0331f8a05"`);
        await queryRunner.query(`ALTER TABLE "rotas" DROP CONSTRAINT "FK_0129a9612c80d4c5bacc626f5b3"`);
        await queryRunner.query(`ALTER TABLE "rotas" DROP CONSTRAINT "FK_931365f8ca9f52dd052c17ee3ec"`);
        await queryRunner.query(`ALTER TABLE "telemetria_pontos" DROP CONSTRAINT "FK_1a793c86be2fd9314ddaf4f9fca"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_b358e930f7a4be79beb05c2cf8"`);
        await queryRunner.query(`DROP TABLE "empresas"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a6a60ec4e2eef7f6fc72bc6466"`);
        await queryRunner.query(`DROP TABLE "entregadores"`);
        await queryRunner.query(`DROP TYPE "public"."entregadores_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."entregadores_veiculo_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_bfd54912f60a438471c6ae4f05"`);
        await queryRunner.query(`DROP TABLE "evento_entregas"`);
        await queryRunner.query(`DROP TYPE "public"."evento_entregas_tipo_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ef9437e4aa012c424b361d679c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_3fc3f1a23340fd0d6463b06cea"`);
        await queryRunner.query(`DROP TABLE "pedidos"`);
        await queryRunner.query(`DROP TYPE "public"."pedidos_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_6bc9d24ca157f9315b01e7aca3"`);
        await queryRunner.query(`DROP TABLE "rota_paradas"`);
        await queryRunner.query(`DROP TYPE "public"."rota_paradas_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_f0a42f47d5fe18d2518d61f1a6"`);
        await queryRunner.query(`DROP TABLE "rotas"`);
        await queryRunner.query(`DROP TYPE "public"."rotas_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_d0bada20eeac4f85e2d694542e"`);
        await queryRunner.query(`DROP TABLE "telemetria_pontos"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a919940e7cd88117c96c7c52ea"`);
        await queryRunner.query(`DROP TABLE "tempo_arestas"`);
    }

}
