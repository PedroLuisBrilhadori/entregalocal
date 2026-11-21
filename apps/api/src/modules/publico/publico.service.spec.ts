import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { Entregador } from '../../database/entities/entregador.entity';
import { EventoEntrega } from '../../database/entities/evento-entrega.entity';
import { Pedido } from '../../database/entities/pedido.entity';
import type { RotaParada } from '../../database/entities/rota-parada.entity';
import { TelemetriaPonto } from '../../database/entities/telemetria-ponto.entity';
import { PublicoService } from './publico.service';

/**
 * Unit tests do acompanhamento público: repositories TypeORM mockados com
 * jest.fn() — foco nas regras de privacidade da posição do motoboy (quem
 * vê o quê, concepção §5/LGPD) e no fail-soft da resposta.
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
    capturadoEm: new Date(Date.now() - 60 * 1000), // 1 min atrás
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

/** mocks padrão: pedido a_caminho com consentimento e ponto fresco */
function cenarioCompleto(mocks: ReturnType<typeof criarService>) {
  mocks.pedidos.findOneBy.mockResolvedValue(pedidoBase());
  mocks.eventos.findOne.mockResolvedValue(null);
  mocks.paradas.find.mockResolvedValue([parada(HOJE)]);
  mocks.entregadores.findOneBy.mockResolvedValue(entregadorConsentindo());
  mocks.telemetria.findOne.mockResolvedValue(pontoFresco());
}

describe('PublicoService.acompanhar', () => {
  it('a_caminho + consentimento + ponto fresco → posição do motoboy presente', async () => {
    const mocks = criarService();
    const ponto = pontoFresco();
    mocks.pedidos.findOneBy.mockResolvedValue(pedidoBase());
    mocks.eventos.findOne.mockResolvedValue(null);
    mocks.paradas.find.mockResolvedValue([parada(HOJE)]);
    mocks.entregadores.findOneBy.mockResolvedValue(entregadorConsentindo());
    mocks.telemetria.findOne.mockResolvedValue(ponto);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.pedidoId).toBe(PEDIDO_ID);
    expect(dto.clientePrimeiroNome).toBe('Alzira'); // só o primeiro nome
    expect(dto.status).toBe('a_caminho');
    expect(dto.posicaoMotoboy).toEqual({
      lat: ponto.lat,
      lon: ponto.lon,
      em: ponto.capturadoEm.toISOString(),
    });
  });

  it('ponto de telemetria velho (10 min) → posição null, resposta segue 200', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.telemetria.findOne.mockResolvedValue({
      ...pontoFresco(),
      capturadoEm: new Date(Date.now() - 10 * 60 * 1000),
    });

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.posicaoMotoboy).toBeNull();
    expect(dto.status).toBe('a_caminho'); // fail-soft: o resto continua lá
    expect(dto.etaMin).toBe(12);
  });

  it('entregador sem consentimento → posição null e telemetria nem é consultada', async () => {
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

  it('status coletado → posição null mesmo com ponto fresco e consentimento', async () => {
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

  it('sem pontos de telemetria → posição null (fail-soft)', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.telemetria.findOne.mockResolvedValue(null);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.posicaoMotoboy).toBeNull();
  });

  it('etaMin e rotaStatus vêm da parada da rota de HOJE, não de rotas antigas', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.paradas.find.mockResolvedValue([
      parada(ONTEM, { etaMin: 99, ordem: 3 }), // rota de ontem: ignorar
      parada(HOJE, { etaMin: 12, ordem: 2 }),
    ]);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.etaMin).toBe(12);
    expect(dto.rotaStatus).toBe('em_andamento');
  });

  it('pedido sem parada em rota hoje → etaMin e rotaStatus null', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.paradas.find.mockResolvedValue([parada(ONTEM)]);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.etaMin).toBeNull();
    expect(dto.rotaStatus).toBeNull();
  });

  it('parada de hoje com etaMin null → etaMin null (não inventa valor)', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.paradas.find.mockResolvedValue([
      parada(HOJE, { etaMin: null, ordem: 2 }),
    ]);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.etaMin).toBeNull();
  });

  it('atualizadoEm = instante do último evento (não o createdAt)', async () => {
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

  it('sem eventos → atualizadoEm cai no createdAt do pedido', async () => {
    const mocks = criarService();
    cenarioCompleto(mocks);
    mocks.eventos.findOne.mockResolvedValue(null);

    const dto = await mocks.service.acompanhar(PEDIDO_ID);

    expect(dto.atualizadoEm).toBe('2026-11-21T12:00:00.000Z');
  });

  it('pedido inexistente → NotFoundException (404)', async () => {
    const mocks = criarService();
    mocks.pedidos.findOneBy.mockResolvedValue(null);

    await expect(mocks.service.acompanhar(PEDIDO_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('a_caminho sem entregadorId → posição null sem consultar nada', async () => {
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
