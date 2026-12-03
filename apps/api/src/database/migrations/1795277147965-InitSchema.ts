import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitSchema1795277147965 implements MigrationInterface {
  name = 'InitSchema1795277147965';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `CREATE TABLE "edge_times" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "edgeId" character varying(64) NOT NULL, "timeSlot" character varying(24) NOT NULL, "avgTimeS" integer NOT NULL, "samples" integer NOT NULL DEFAULT '0', "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_0b53f6a56d51be82edb9233dee3" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_a919940e7cd88117c96c7c52ea" ON "edge_times" ("edgeId", "timeSlot") `,
    );
    await queryRunner.query(
      `CREATE TABLE "telemetry_points" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "courierId" uuid NOT NULL, "routeId" uuid, "lat" double precision NOT NULL, "lon" double precision NOT NULL, "speedKmh" real, "batteryLevel" real, "accuracyM" real, "state" character varying(16), "capturedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_24b19cf690610090ab6e1509efd" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_d0bada20eeac4f85e2d694542e" ON "telemetry_points" ("courierId", "capturedAt") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."routes_status_enum" AS ENUM('planned', 'in_progress', 'completed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "routes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "companyId" uuid NOT NULL, "courierId" uuid NOT NULL, "date" date NOT NULL, "status" "public"."routes_status_enum" NOT NULL DEFAULT 'planned', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_c08dde637b0c37c7e5291c6b5ad" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f0a42f47d5fe18d2518d61f1a6" ON "routes" ("companyId", "date") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."route_stops_status_enum" AS ENUM('pending', 'en_route', 'arrived', 'delivered', 'failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "route_stops" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "routeId" uuid NOT NULL, "orderId" uuid NOT NULL, "sequence" smallint NOT NULL, "etaMin" smallint, "status" "public"."route_stops_status_enum" NOT NULL DEFAULT 'pending', CONSTRAINT "PK_3b1f9a9d704aa80a29fd7071948" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_6bc9d24ca157f9315b01e7aca3" ON "route_stops" ("routeId", "sequence") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."orders_status_enum" AS ENUM('created', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "orders" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "companyId" uuid NOT NULL, "customerName" character varying(120) NOT NULL, "customerPhone" character varying(20) NOT NULL, "addressText" character varying(200) NOT NULL, "lat" double precision, "lon" double precision, "amountToCollect" numeric(10,2), "notes" text, "status" "public"."orders_status_enum" NOT NULL DEFAULT 'created', "routeId" uuid, "courierId" uuid, "deliverBy" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ebb5680ed29a24efdc586846725" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_3fc3f1a23340fd0d6463b06cea" ON "orders" ("companyId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ef9437e4aa012c424b361d679c" ON "orders" ("companyId", "status") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."delivery_events_type_enum" AS ENUM('created', 'assigned', 'picked_up', 'in_transit', 'arrived', 'delivered', 'failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "delivery_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "orderId" uuid NOT NULL, "type" "public"."delivery_events_type_enum" NOT NULL, "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL, "lat" double precision, "lon" double precision, "payload" jsonb, CONSTRAINT "PK_91f1a9e330c7dd43ade677b99c2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_bfd54912f60a438471c6ae4f05" ON "delivery_events" ("orderId", "occurredAt") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."couriers_vehicle_enum" AS ENUM('motorcycle', 'bicycle', 'car')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."couriers_status_enum" AS ENUM('offline', 'available', 'on_route')`,
    );
    await queryRunner.query(
      `CREATE TABLE "couriers" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "companyId" uuid NOT NULL, "name" character varying(120) NOT NULL, "phone" character varying(20) NOT NULL, "vehicle" "public"."couriers_vehicle_enum" NOT NULL DEFAULT 'motorcycle', "status" "public"."couriers_status_enum" NOT NULL DEFAULT 'offline', "locationConsent" boolean NOT NULL DEFAULT false, "consentedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_812545842bfa52f5dae0d9f7ac1" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a6a60ec4e2eef7f6fc72bc6466" ON "couriers" ("companyId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "companies" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(120) NOT NULL, "slug" character varying(60) NOT NULL, "taxId" character varying(20), "phone" character varying(20), "lat" double precision, "lon" double precision, "active" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ce7b122b37c6499bfd6520873e1" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_b358e930f7a4be79beb05c2cf8" ON "companies" ("slug") `,
    );
    await queryRunner.query(
      `ALTER TABLE "telemetry_points" ADD CONSTRAINT "FK_1a793c86be2fd9314ddaf4f9fca" FOREIGN KEY ("courierId") REFERENCES "couriers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "routes" ADD CONSTRAINT "FK_931365f8ca9f52dd052c17ee3ec" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "routes" ADD CONSTRAINT "FK_0129a9612c80d4c5bacc626f5b3" FOREIGN KEY ("courierId") REFERENCES "couriers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "route_stops" ADD CONSTRAINT "FK_f0a9da00eb68253f8c0331f8a05" FOREIGN KEY ("routeId") REFERENCES "routes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "route_stops" ADD CONSTRAINT "FK_38a0cd5e85655de8c48f8e9e42e" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "FK_7132d1f3c6f57e044fef8426e5c" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "delivery_events" ADD CONSTRAINT "FK_436cd106e3cc256743888ad4370" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "delivery_events" DROP CONSTRAINT "FK_436cd106e3cc256743888ad4370"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "FK_7132d1f3c6f57e044fef8426e5c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "route_stops" DROP CONSTRAINT "FK_38a0cd5e85655de8c48f8e9e42e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "route_stops" DROP CONSTRAINT "FK_f0a9da00eb68253f8c0331f8a05"`,
    );
    await queryRunner.query(
      `ALTER TABLE "routes" DROP CONSTRAINT "FK_0129a9612c80d4c5bacc626f5b3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "routes" DROP CONSTRAINT "FK_931365f8ca9f52dd052c17ee3ec"`,
    );
    await queryRunner.query(
      `ALTER TABLE "telemetry_points" DROP CONSTRAINT "FK_1a793c86be2fd9314ddaf4f9fca"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b358e930f7a4be79beb05c2cf8"`,
    );
    await queryRunner.query(`DROP TABLE "companies"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a6a60ec4e2eef7f6fc72bc6466"`,
    );
    await queryRunner.query(`DROP TABLE "couriers"`);
    await queryRunner.query(`DROP TYPE "public"."couriers_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."couriers_vehicle_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_bfd54912f60a438471c6ae4f05"`,
    );
    await queryRunner.query(`DROP TABLE "delivery_events"`);
    await queryRunner.query(`DROP TYPE "public"."delivery_events_type_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ef9437e4aa012c424b361d679c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_3fc3f1a23340fd0d6463b06cea"`,
    );
    await queryRunner.query(`DROP TABLE "orders"`);
    await queryRunner.query(`DROP TYPE "public"."orders_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6bc9d24ca157f9315b01e7aca3"`,
    );
    await queryRunner.query(`DROP TABLE "route_stops"`);
    await queryRunner.query(`DROP TYPE "public"."route_stops_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f0a42f47d5fe18d2518d61f1a6"`,
    );
    await queryRunner.query(`DROP TABLE "routes"`);
    await queryRunner.query(`DROP TYPE "public"."routes_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_d0bada20eeac4f85e2d694542e"`,
    );
    await queryRunner.query(`DROP TABLE "telemetry_points"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a919940e7cd88117c96c7c52ea"`,
    );
    await queryRunner.query(`DROP TABLE "edge_times"`);
  }
}
