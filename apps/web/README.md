# entregalocal — web dashboard

Merchant dashboard (Cravinhos/SP pilot). React + Vite + TypeScript + Tailwind CSS v4 + MapLibre (OpenFreeMap tiles, no API key). Server state with `@tanstack/react-query` v5.

## Running

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

Copy `.env.example` to `.env.local` and adjust if needed:

```
VITE_API_URL=http://localhost:3000   # NestJS API URL (apps/api)
```

## Offline / demo behavior

During the pilot, the API is not always up: all lists use react-query's `placeholderData` with realistic Cravinhos mocks (`src/api/mock.ts`) and fall back to those same mocks if the API fails — the UI never breaks, it just shows an "API offline" warning. Creating a new order (**POST** `/companies/:companyId/orders` → "New order") requires the API to be running; the error appears inside the modal.

Login is via SSO (`/login`) with optional demo mode — use "I just want to view the demo →".

## Build

```bash
pnpm build      # tsc (typecheck) + vite build → dist/
pnpm preview    # serve build
```

## Structure

- `src/api/types.ts` — DTOs mirroring the NestJS API contract (source of truth: `apps/api/src/modules/*/dtos`)
- `src/api/client.ts` — fetch wrapper (`VITE_API_URL`) + typed helpers (orders, couriers, routes); fixed pilot `DEMO_COMPANY_ID`
- `src/api/capture.ts` — photo capture + mode/plan API helpers
- `src/api/mock.ts` — demo data (Cravinhos)
- `src/hooks/queries.ts` — react-query hooks with mock fallback
- `src/pages/` — dashboard, my day, orders, routes (MapLibre), couriers, track order, login
