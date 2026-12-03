import type { Courier, Order, Route } from './types';

/**
 * Cravinhos/SP demonstration data. Serve as react-query `placeholderData`
 * and as fallback when the API is offline — the UI never breaks without a
 * backend (pilot runs long periods without API running).
 */

export const DEMO_COMPANY_NAME = 'Warm Bread Bakery';

/** Today's local date in YYYY-MM-DD format (same format as `?date=` filter of
 *  GET /companies/:companyId/routes). */
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

/** Most recent battery level per courier (would come from telemetry). */
export interface CourierBattery {
  courierId: string;
  name: string;
  batteryLevel: number;
}

/** Average time per delivery in Cravinhos (mock — API doesn't expose yet). */
export const MOCK_AVG_TIME_MIN = 24;

export const COMPANY_ID = '00000000-0000-4000-8000-000000000001';
export const DEMO_ROUTE_ID = '11111111-1111-4111-8111-111111111111';

const COURIER_IDS = {
  marcos: '44444444-4444-4444-8444-444444444444',
  juliana: '55555555-5555-4555-8555-555555555555',
  rafael: '66666666-6666-4666-8666-666666666666',
  douglas: '77777777-7777-4777-8777-777777777777',
};

/** Today's ISO date with fixed hour/minute (keeps mocks always "fresh"). */
function today(hour: number, minute: number): string {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function yesterday(hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export const mockCouriers: Courier[] = [
  {
    id: COURIER_IDS.juliana,
    companyId: COMPANY_ID,
    name: 'Juliana Ferreira',
    phone: '(16) 99812-4471',
    vehicle: 'motorcycle',
    status: 'on_route',
    locationConsent: true,
  },
  {
    id: COURIER_IDS.marcos,
    companyId: COMPANY_ID,
    name: 'Marcos Oliveira',
    phone: '(16) 99643-2098',
    vehicle: 'motorcycle',
    status: 'available',
    locationConsent: true,
  },
  {
    id: COURIER_IDS.rafael,
    companyId: COMPANY_ID,
    name: 'Rafael Santos',
    phone: '(16) 99771-8334',
    vehicle: 'bicycle',
    status: 'available',
    locationConsent: true,
  },
  {
    id: COURIER_IDS.douglas,
    companyId: COMPANY_ID,
    name: 'Douglas Lima',
    phone: '(16) 99458-1120',
    vehicle: 'car',
    status: 'offline',
    locationConsent: false,
  },
];

export const mockBatteries: CourierBattery[] = [
  { courierId: COURIER_IDS.juliana, name: 'Juliana Ferreira', batteryLevel: 64 },
  { courierId: COURIER_IDS.marcos, name: 'Marcos Oliveira', batteryLevel: 87 },
  { courierId: COURIER_IDS.rafael, name: 'Rafael Santos', batteryLevel: 91 },
  { courierId: COURIER_IDS.douglas, name: 'Douglas Lima', batteryLevel: 100 },
];

export const mockOrders: Order[] = [
  {
    id: 'a1b2c3d4-0001-4001-8001-000000000001',
    companyId: COMPANY_ID,
    customerName: 'Dona Marta',
    customerPhone: '(16) 99123-4567',
    addressText: 'Rua Sete de Setembro, 120 - Centro',
    lat: -21.3405,
    lon: -47.7295,
    amountToCollect: 25.9,
    notes: 'Sliced bread and 2 cheese breads',
    status: 'delivered',
    routeId: DEMO_ROUTE_ID,
    courierId: COURIER_IDS.juliana,
    createdAt: today(9, 12),
  },
  {
    id: 'a1b2c3d4-0002-4002-8002-000000000002',
    companyId: COMPANY_ID,
    customerName: 'Antônio Ribeiro',
    customerPhone: '(16) 99234-5678',
    addressText: 'Rua Barão do Rio Branco, 45 - Centro',
    lat: -21.3388,
    lon: -47.7332,
    amountToCollect: 42.0,
    notes: null,
    status: 'delivered',
    routeId: DEMO_ROUTE_ID,
    courierId: COURIER_IDS.juliana,
    createdAt: today(9, 15),
  },
  {
    id: 'a1b2c3d4-0003-4003-8003-000000000003',
    companyId: COMPANY_ID,
    customerName: 'Cida Rocha',
    customerPhone: '(16) 99345-6789',
    addressText: 'Rua Prudente de Moraes, 210 - Centro',
    lat: -21.3431,
    lon: -47.735,
    amountToCollect: 18.5,
    notes: 'Change for R$ 20.00',
    status: 'delivered',
    routeId: DEMO_ROUTE_ID,
    courierId: COURIER_IDS.juliana,
    createdAt: today(9, 31),
  },
  {
    id: 'a1b2c3d4-0004-4004-8004-000000000004',
    companyId: COMPANY_ID,
    customerName: 'João Baptista',
    customerPhone: '(16) 99456-7890',
    addressText: 'Rua Nove de Julho, 33 - Vila Xavier',
    lat: -21.3452,
    lon: -47.7322,
    amountToCollect: 67.9,
    notes: null,
    status: 'in_transit',
    routeId: DEMO_ROUTE_ID,
    courierId: COURIER_IDS.juliana,
    createdAt: today(10, 5),
  },
  {
    id: 'a1b2c3d4-0005-4005-8005-000000000005',
    companyId: COMPANY_ID,
    customerName: 'Terezinha Souza',
    customerPhone: '(16) 99567-8901',
    addressText: 'Rua Rui Barbosa, 512 - Jardim América',
    lat: -21.3447,
    lon: -47.7279,
    amountToCollect: 33.0,
    notes: 'Deliver at the back gate',
    status: 'in_transit',
    routeId: DEMO_ROUTE_ID,
    courierId: COURIER_IDS.juliana,
    createdAt: today(10, 18),
  },
  {
    id: 'a1b2c3d4-0006-4006-8006-000000000006',
    companyId: COMPANY_ID,
    customerName: 'Carlos Eduardo',
    customerPhone: '(16) 99678-9012',
    addressText: 'Rua XV de Novembro, 78 - Centro',
    lat: -21.3411,
    lon: -47.7261,
    amountToCollect: 12.0,
    notes: null,
    status: 'picked_up',
    routeId: DEMO_ROUTE_ID,
    courierId: COURIER_IDS.juliana,
    createdAt: today(10, 40),
  },
  {
    id: 'a1b2c3d4-0007-4007-8007-000000000007',
    companyId: COMPANY_ID,
    customerName: 'Maria Aparecida',
    customerPhone: '(16) 99789-0123',
    addressText: 'Rua Duque de Caxias, 301 - Jardim das Palmeiras',
    lat: null,
    lon: null,
    amountToCollect: 89.9,
    notes: 'Birthday cake — fragile',
    status: 'created',
    routeId: null,
    courierId: null,
    createdAt: today(11, 2),
  },
  {
    id: 'a1b2c3d4-0008-4008-8008-000000000008',
    companyId: COMPANY_ID,
    customerName: 'Nelson Prado',
    customerPhone: '(16) 99890-1234',
    addressText: 'Av. Presidente Kennedy, 890 - Jardim Primavera',
    lat: -21.3372,
    lon: -47.7247,
    amountToCollect: 55.0,
    notes: 'Client absent — reschedule for tomorrow',
    status: 'failed',
    routeId: DEMO_ROUTE_ID,
    courierId: COURIER_IDS.juliana,
    createdAt: yesterday(16, 40),
  },
  {
    // created + georeferenced: allows demonstrating route planning
    // even with API offline (mock fallback).
    id: 'a1b2c3d4-0009-4009-8009-000000000009',
    companyId: COMPANY_ID,
    customerName: 'Sérgio Almeida',
    customerPhone: '(16) 99901-2345',
    addressText: 'Rua Coronel Manuel Antônio, 55 - Centro',
    lat: -21.3389,
    lon: -47.7306,
    amountToCollect: 29.9,
    notes: null,
    status: 'created',
    routeId: null,
    courierId: null,
    createdAt: today(11, 26),
  },
];

/** Demo route (Route format): 6 stops in Cravinhos center,
 *  plausible coordinates around [-21.342, -47.731]. Route geometry does not
 *  come from API — map fetches from OSRM with straight-line fallback. */
export const mockRoutes: Route[] = [
  {
    id: DEMO_ROUTE_ID,
    date: todayISO(),
    status: 'in_progress',
    courierId: COURIER_IDS.juliana,
    courierName: 'Juliana Ferreira',
    estimatedDurationMin: 58,
    returnMin: 6,
    stops: [
      {
        sequence: 1,
        orderId: 'a1b2c3d4-0001-4001-8001-000000000001',
        customerName: 'Dona Marta',
        addressText: 'Rua Sete de Setembro, 120 - Centro',
        status: 'delivered',
        lat: -21.3405,
        lon: -47.7295,
        etaMin: 8,
      },
      {
        sequence: 2,
        orderId: 'a1b2c3d4-0002-4002-8002-000000000002',
        customerName: 'Antônio Ribeiro',
        addressText: 'Rua Barão do Rio Branco, 45 - Centro',
        status: 'delivered',
        lat: -21.3388,
        lon: -47.7332,
        etaMin: 16,
      },
      {
        sequence: 3,
        orderId: 'a1b2c3d4-0003-4003-8003-000000000003',
        customerName: 'Cida Rocha',
        addressText: 'Rua Prudente de Moraes, 210 - Centro',
        status: 'delivered',
        lat: -21.3431,
        lon: -47.735,
        etaMin: 23,
      },
      {
        sequence: 4,
        orderId: 'a1b2c3d4-0004-4004-8004-000000000004',
        customerName: 'João Baptista',
        addressText: 'Rua Nove de Julho, 33 - Vila Xavier',
        status: 'en_route',
        lat: -21.3452,
        lon: -47.7322,
        etaMin: 34,
      },
      {
        sequence: 5,
        orderId: 'a1b2c3d4-0005-4005-8005-000000000005',
        customerName: 'Terezinha Souza',
        addressText: 'Rua Rui Barbosa, 512 - Jardim América',
        status: 'en_route',
        lat: -21.3447,
        lon: -47.7279,
        etaMin: 47,
      },
      {
        sequence: 6,
        orderId: 'a1b2c3d4-0006-4006-8006-000000000006',
        customerName: 'Carlos Eduardo',
        addressText: 'Rua XV de Novembro, 78 - Centro',
        status: 'pending',
        lat: -21.3411,
        lon: -47.7261,
        etaMin: 58,
      },
    ],
  },
];
