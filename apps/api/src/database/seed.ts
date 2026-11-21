/**
 * Seed de demo: empresa com id FIXO (o dashboard web aponta para ele),
 * dois entregadores e cinco pedidos com coordenadas reais de Cravinhos.
 * Roda fora do Nest (tsx src/database/seed.ts) — idempotente.
 */
import 'reflect-metadata';
import dataSource from '../data-source';
import { Empresa } from './entities/empresa.entity';
import { Entregador } from './entities/entregador.entity';
import { Pedido } from './entities/pedido.entity';

/** UUID v4 canônico (version/variant válidos p/ @IsUUID) com sufixo 1 = demo */
export const EMPRESA_DEMO_ID = '00000000-0000-4000-8000-000000000001';

async function main() {
  await dataSource.initialize();
  const empresas = dataSource.getRepository(Empresa);
  const entregadores = dataSource.getRepository(Entregador);
  const pedidos = dataSource.getRepository(Pedido);

  // idempotente por etapa — cada bloco cria só o que falta
  const empresa = await empresas.findOneBy({ id: EMPRESA_DEMO_ID });
  if (!empresa) {
    await empresas.save(
      empresas.create({
        id: EMPRESA_DEMO_ID,
        nome: 'Padaria Pão Quente (demo)',
        slug: 'pao-quente',
        telefone: '(16) 99123-4567',
        lat: -21.3403,
        lon: -47.7292,
      }),
    );
    console.log('seed: empresa demo criada');
  }

  await empresas.save(
    empresas.create({
      id: EMPRESA_DEMO_ID,
      nome: 'Padaria Pão Quente (demo)',
      slug: 'pao-quente',
      telefone: '(16) 99123-4567',
      lat: -21.3403,
      lon: -47.7292,
    }),
  );

  if (!(await entregadores.findOneBy({ empresaId: EMPRESA_DEMO_ID }))) {
    await entregadores.save(
      entregadores.create({
        empresaId: EMPRESA_DEMO_ID,
        nome: 'Tião',
        telefone: '(16) 99888-1111',
        veiculo: 'moto',
        consentimentoLocalizacao: true,
        consentidoEm: new Date(),
      }),
    );
    await entregadores.save(
      entregadores.create({
        empresaId: EMPRESA_DEMO_ID,
        nome: 'Marlene',
        telefone: '(16) 99777-2222',
        veiculo: 'bicicleta',
        consentimentoLocalizacao: false,
      }),
    );
    console.log('seed: 2 entregadores criados');
  }

  // coordenadas dentro da mancha urbana de Cravinhos (docs/mapa-cravinhos.md)
  const demos: Array<[string, string, string, number, number, number]> = [
    ['Dona Alzira', '(16) 99111-0001', 'Rua Cravinhos, 120 - Centro', -21.3365, -47.7256, 18.5],
    ['Seu Bento', '(16) 99111-0002', 'Av. dos Trabalhadores, 455', -21.3482, -47.734, 24],
    ['Cida Mercearia', '(16) 99111-0003', 'Rua das Palmeiras, 88 - Jd. Primavera', -21.3389, -47.7417, 32.9],
    ['Doutor Rafael', '(16) 99111-0004', 'Rua Santo Antônio, 300', -21.349, -47.7195, 15],
    ['Sônia', '(16) 99111-0005', 'Rua Bela Vista, 12 - Vila Operária', -21.3332, -47.735, 21.4],
  ];
  if ((await pedidos.countBy({ empresaId: EMPRESA_DEMO_ID })) === 0) {
    for (const [nome, fone, end, lat, lon, valor] of demos) {
      await pedidos.save(
        pedidos.create({
          empresaId: EMPRESA_DEMO_ID,
          clienteNome: nome,
          clienteTelefone: fone,
          enderecoTexto: end,
          lat,
          lon,
          valorCobrar: String(valor),
          status: 'criado',
        }),
      );
    }
    console.log('seed: 5 pedidos criados');
  }

  // chave de integração fixa de DEV (nunca usar em produção) — ver docs
  const chaves = dataSource.getRepository(
    (await import('./entities/api-key.entity')).ApiKey,
  );
  const { ApiKeyGuard } = await import('../modules/integracoes/api-key.guard');
  const CHAVE_DEV = 'el_dev0000000000000000000000000000';
  if (!(await chaves.findOneBy({ nome: 'PDV demo (dev)' }))) {
    await chaves.save(
      chaves.create({
        empresaId: EMPRESA_DEMO_ID,
        nome: 'PDV demo (dev)',
        chaveHash: ApiKeyGuard.hash(CHAVE_DEV),
        prefixo: CHAVE_DEV.slice(0, 11),
      }),
    );
    console.log(`seed: chave de integração dev criada (X-API-Key: ${CHAVE_DEV})`);
  }

  // usuário demo do dashboard (dev) — demo@entregalocal / demo1234
  const { default: bcrypt } = await import('bcryptjs');
  const Usuario = (await import('./entities/usuario.entity')).Usuario;
  const usuarios = dataSource.getRepository(Usuario);
  if (!(await usuarios.findOneBy({ email: 'demo@entregalocal.com' }))) {
    await usuarios.save(
      usuarios.create({
        empresaId: EMPRESA_DEMO_ID,
        nome: 'Demo Pão Quente',
        email: 'demo@entregalocal.com',
        senhaHash: await bcrypt.hash('demo1234', 10),
        papel: 'admin',
      }),
    );
    console.log('seed: usuário demo criado (demo@entregalocal.com / demo1234)');
  }

  console.log('seed: concluída (idempotente)');
  await dataSource.destroy();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
