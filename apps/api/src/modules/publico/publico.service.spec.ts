import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { EventoEntrega } from '../../database/entities/evento-entrega.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import type { RotaParada } from '../../database/entities/rota-parada.entity';
import { TelemetriaPonto } from '../../database/entities/telemetria-ponto.entity';
import { PublicoService } from './publico.service';

/**
 * Unit tests for public tracking: TypeORM repositories mocked with
 * jest.fn() — focus on motoboy position privacy rules (who
 * sees what, design §5/LGPD) and response fail-soft.
 */

const PEDIDO_ID = '10000000-0000-4000-8000-000000000001';
const ENTREGADOR_ID = '20000000-0000-4000-8000-000000000002';

const HOJE = new Date().toISOString().slice(0, 10);
const ONTEM = new Date(Date.now() - 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);

function pedidoBase(overrides: Partial<Pedido> = {}): Pedido {
  return {
    id: PEDIDO_ID,
    empresaId: '30000000-0000-4000-8000-000000000003',
    clienteNome: 'Alzira Pereira Souza',
    clienteTelefone: '(16) 99999-0000',
    enderecoTexto: 'Rua Tiradentes, 100',
    lat: -21.34,
    lon: -47.73,
    status: 'a_caminho',
    rotaId: null,
    entregadorId: ENTREGADOR_ID,
    createdAt: new Date('2026-11-21T12:00:00Z'),
    ...overrides,
  } as Pedido;
}

function entregadorConsentindo(): Entregador {
  return {
    id: ENTREGADOR_ID,
    empresaId: '30000000-0000-4000-8000-000000000003',
    nome: 'João Motoboy',
    telefone: '(16) 98888-7777',
    veiculo: 'moto',
    status: 'em_rota',
    consentimentoLocalizacao: true,
    consentidoEm: new Date('2026-11-20T08:00:00Z'),
    createdAt: new Date('2026-11-01T08:00:00Z'),
  } as Entregador;
}

function pontoFresco(lat = -21.3403, lon = -47.7292): TelemetriaPonto {
  return {
    id: '40000000-0000-4000-8000-000000000004',
    entregadorId: ENTREGADOR_ID,
    rotaId: null,
    lat,
    lon,
    capturadoEm: new Date(Date.now() - 60 * 1000), // 1 min ago
    recebidoEm: new Date(),
  } as TelemetriaPonto;
}

function parada(
  data: string,
  overrides: Partial<RotaParada> = {},
): RotaParada {
  return {
    id: '50000000-0000-4000-8000-000000000005',
    rotaId: '60000000-0000-4000-8000-000000000006',
    pedidoId: PEDIDO_ID,
    ordem: 2,
    etaMin: 12,
    status: 'em_rota',
    rota: {
      id: '60000000-0000-4000-8000-000000000006',
      data,
      status: 'em_andamento',
    } as RotaParada['rota'],
    ...overrides,
  } as RotaParada;
}

function criarService() {
  const pedidos = { findOneBy: jest.fn() };
  const eventos = { findOne: jest.fn() };
  const paradas = { find: jest.fn() };
  const entregadores = { findOneBy: jest.fn() };
  const telemetria = { findOne: jest.fn() };
  const service = new PublicoService(
    pedidos as unknown as Repository<Pedido>,
    eventos as unknown as Repository<EventoEntrega>,
    paradas as unknown as Repository<RotaParada>,
    entregadores as unknown as Repository<Entregador>,
    telemetria as unknown as Repository<TelemetriaPonto>,
  );
  return { service, pedidos, eventos, paradas, entregadores, telemetria };
}

/** default mocks: a_caminho order with consent and fresh point */
function cenarioCompleto(mocks: ReturnType<typeof criarService>) {
  mocks.pedidos.findOneBy.mockResolvedValue(pedidoBase());
  mocks.eventos.findOne.mockResolvedValue(null);
  mocks.paradas.find.mockResolvedValue([parada(HOJE)]);
  mocks.entregadores.findOneBy.mockResolvedValue(entregadorConsentindo());
  mocks.telemetria.findOne.mockResolvedValue(pontoFresco());
}

describe('PublicoService.acompanhar', () => {
  it('a_caminho + consent + fresh point → courier position present', async () => {
    const mocks = criarService();
    const ponto = pontoFresco();
    mocks.pedidos.findOneBy.mockResolvedValue(pedidoBase());
    mocks.eventos.findOne.mockResolvedValue(null);
    mocks.paradas.find.mockResolvedValue([parada(HOJE)]);
    mocks.entregadores.findOneBy.mockResolvedValue(entregadorConsentindo());
    mocks.telemetria.findOne.mockResolvedValue(ponto);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.pedidoId).toBe(PEDIDO_ID);
    expect(dto.clientePrimeiroNome).toBe('Alzira'); // first name only
    expect(dto.status).toBe('a_caminho');
    expect(dto.posicaoMotoboy).toEqual({
      lat: ponto.lat,
      lon: ponto.lon,
      em: ponto.capturadoEm.toISOString(),
    });
  });

  it('stale telemetry point (10 min) → position null, response remains 200', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.telemetria.findOne.mockResolvedValue({
      ...pontoFresco(),
      capturadoEm: new Date(Date.now() - 10 * 60 * 1000),
    });

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.posicaoMotoboy).toBeNull();
    expect(dto.status).toBe('a_caminho'); // fail-soft: the rest is still there
    expect(dto.etaMin).toBe(12);
  });

  it('courier without consent → position null and telemetry is not even queried', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.entregadores.findOneBy.mockResolvedValue({
      ...entregadorConsentindo(),
      consentimentoLocalizacao: false,
    });

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.posicaoMotoboy).toBeNull();
    expect(mocks.telemetria.findOne).not.toHaveBeenCalled();
  });

  it('coletado status → position null even with fresh point and consent', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.pedidos.findOneBy.mockResolvedValue(
      pedidoBase({ status: 'coletado' }),
    );

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.status).toBe('coletado');
    expect(dto.posicaoMotoboy).toBeNull();
    expect(mocks.entregadores.findOneBy).not.toHaveBeenCalled();
    expect(mocks.telemetria.findOne).not.toHaveBeenCalled();
  });

  it('no telemetry points → position null (fail-soft)', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.telemetria.findOne.mockResolvedValue(null);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.posicaoMotoboy).toBeNull();
  });

  it("etaMin and rotaStatus come from TODAY's route stop, not from old routes", async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.paradas.find.mockResolvedValue([
      parada(ONTEM, { etaMin: 99, ordem: 3 }), // yesterday's route: ignore
      parada(HOJE, { etaMin: 12, ordem: 2 }),
    ]);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.etaMin).toBe(12);
    expect(dto.rotaStatus).toBe('em_andamento');
  });

  it('order with no route stop today → etaMin and rotaStatus null', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.paradas.find.mockResolvedValue([parada(ONTEM)]);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.etaMin).toBeNull();
    expect(dto.rotaStatus).toBeNull();
  });

  it("today's stop with etaMin null → etaMin null (does not invent value)", async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.paradas.find.mockResolvedValue([
      parada(HOJE, { etaMin: null, ordem: 2 }),
    ]);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.etaMin).toBeNull();
  });

  it('atualizadoEm = timestamp of the last event (not createdAt)', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    const em = new Date('2026-11-21T12:34:56Z');
    mocks.eventos.findOne.mockResolvedValue({
      pedidoId: PEDIDO_ID,
      tipo: 'a_caminho',
      em,
    } as EventoEntrega);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.atualizadoEm).toBe(em.toISOString());
  });

  it('no events → atualizadoEm falls back to order createdAt', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.eventos.findOne.mockResolvedValue(null);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.atualizadoEm).toBe('2026-11-21T12:00:00.000Z');
  });

  it('non-existent order → NotFoundException (404)', async () => {
    const mocks = criarService();
    mocks.pedidos.findOneBy.mockResolvedValue(null);

    await expect(mocks.service.acompanhar(PEDIDO_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('a_caminho without entregadorId → position null without querying anything', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.pedidos.findOneBy.mockResolvedValue(
      pedidoBase({ entregadorId: null }),
    );

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.posicaoMotoboy).toBeNull();
    expect(mocks.entregadores.findOneBy).not.toHaveBeenCalled();
  });
});
