/**
 * Demo seed: company with FIXED id (web dashboard points to it),
 * two couriers and five orders with real Cravinhos coordinates.
 * Runs outside Nest (tsx src/database/seed.ts) — idempotent.
 */
import 'reflect-metadata';
import dataSource from '../data-source';
import { ApiKey } from './entities/api-key.entity';
import { Company } from './entities/company.entity';
import { Courier } from './entities/courier.entity';
import { Order } from './entities/order.entity';
import { User } from './entities/user.entity';

/** Canonical UUID v4 (valid version/variant for @IsUUID) with suffix 1 = demo */
export const DEMO_COMPANY_ID = '00000000-0000-4000-8000-000000000001';

async function main() {
  await dataSource.initialize();
  const companies = dataSource.getRepository(Company);
  const couriers = dataSource.getRepository(Courier);
  const orders = dataSource.getRepository(Order);

  // idempotent by step — each block creates only what is missing
  const existing = await companies.findOneBy({ id: DEMO_COMPANY_ID });
  if (!existing) {
    await companies.save(
      companies.create({
        id: DEMO_COMPANY_ID,
        name: 'Warm Bread Bakery (demo)',
        slug: 'pao-quente',
        phone: '(16) 99123-4567',
        lat: -21.3403,
        lon: -47.7292,
      }),
    );
    console.log('seed: demo company created');
  }

  await companies.save(
    companies.create({
      id: DEMO_COMPANY_ID,
      name: 'Warm Bread Bakery (demo)',
      slug: 'pao-quente',
      phone: '(16) 99123-4567',
      lat: -21.3403,
      lon: -47.7292,
    }),
  );

  if (!(await couriers.findOneBy({ companyId: DEMO_COMPANY_ID }))) {
    await couriers.save(
      couriers.create({
        companyId: DEMO_COMPANY_ID,
        name: 'Tião',
        phone: '(16) 99888-1111',
        vehicle: 'motorcycle',
        locationConsent: true,
        consentedAt: new Date(),
      }),
    );
    await couriers.save(
      couriers.create({
        companyId: DEMO_COMPANY_ID,
        name: 'Marlene',
        phone: '(16) 99777-2222',
        vehicle: 'bicycle',
        locationConsent: false,
      }),
    );
    console.log('seed: 2 couriers created');
  }

  // coordinates within the urban area of Cravinhos (docs/cravinhos-map.md)
  const demos: Array<[string, string, string, number, number, number]> = [
    ['Dona Alzira', '(16) 99111-0001', 'Rua Cravinhos, 120 - Centro', -21.3365, -47.7256, 18.5],
    ['Seu Bento', '(16) 99111-0002', 'Av. dos Trabalhadores, 455', -21.3482, -47.734, 24],
    ['Cida Mercearia', '(16) 99111-0003', 'Rua das Palmeiras, 88 - Jd. Primavera', -21.3389, -47.7417, 32.9],
    ['Doutor Rafael', '(16) 99111-0004', 'Rua Santo Antônio, 300', -21.349, -47.7195, 15],
    ['Sônia', '(16) 99111-0005', 'Rua Bela Vista, 12 - Vila Operária', -21.3332, -47.735, 21.4],
  ];
  if ((await orders.countBy({ companyId: DEMO_COMPANY_ID })) === 0) {
    for (const [name, phone, address, lat, lon, amount] of demos) {
      await orders.save(
        orders.create({
          companyId: DEMO_COMPANY_ID,
          customerName: name,
          customerPhone: phone,
          addressText: address,
          lat,
          lon,
          amountToCollect: String(amount),
          status: 'created',
        }),
      );
    }
    console.log('seed: 5 orders created');
  }

  // fixed DEV integration key (never use in production) — see docs
  const apiKeys = dataSource.getRepository(ApiKey);
  const { ApiKeyGuard } = await import('../modules/integrations/api-key.guard');
  const DEV_KEY = 'el_dev0000000000000000000000000000';
  if (!(await apiKeys.findOneBy({ name: 'POS demo (dev)' }))) {
    await apiKeys.save(
      apiKeys.create({
        companyId: DEMO_COMPANY_ID,
        name: 'POS demo (dev)',
        keyHash: ApiKeyGuard.hash(DEV_KEY),
        prefix: DEV_KEY.slice(0, 11),
      }),
    );
    console.log(`seed: dev integration key created (X-API-Key: ${DEV_KEY})`);
  }

  // dashboard demo user (dev) — real authentication is SSO/Authentik
  const users = dataSource.getRepository(User);
  if (!(await users.findOneBy({ email: 'demo@entregalocal.com' }))) {
    await users.save(
      users.create({
        companyId: DEMO_COMPANY_ID,
        name: 'Warm Bread Demo',
        email: 'demo@entregalocal.com',
        passwordHash: '(sso)',
        role: 'admin',
      }),
    );
    console.log('seed: demo user created (demo@entregalocal.com, login via SSO)');
  }

  console.log('seed: completed (idempotent)');
  await dataSource.destroy();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
