# entregalocal — dashboard web

Dashboard do comerciante (piloto Cravinhos/SP). React + Vite + TypeScript +
Tailwind CSS v4 + MapLibre (tiles OpenFreeMap, sem API key). Estado de servidor
com `@tanstack/react-query` v5.

## Rodar

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

Copie `.env.example` para `.env.local` e ajuste se necessário:

```
VITE_API_URL=http://localhost:3000   # URL da API NestJS (apps/api)
```

## Comportamento offline / demo

No piloto a API nem sempre está no ar: todas as listas usam `placeholderData`
do react-query com mocks realistas de Cravinhos (`src/api/mock.ts`) e caem
nesses mesmos mocks se a API falhar — a UI nunca quebra, só mostra um aviso
"API offline". O **POST** de novo pedido (`/pedidos` → "Novo pedido") requer a
API de pé; o erro aparece dentro do modal.

Login é stub (`/login`): autenticação entra na fase 2 — use "Entrar como
demonstração".

## Build

```bash
pnpm build      # tsc (typecheck) + vite build → dist/
pnpm preview    # serve o build
```

## Estrutura

- `src/api/types.ts` — DTOs espelhando o contrato da API NestJS (fonte de
  verdade: `apps/api/src/modules/*/dtos`)
- `src/api/client.ts` — fetch wrapper (`VITE_API_URL`) + helpers tipados
  (pedidos, entregadores, rotas); `EMPRESA_DEMO_ID` fixo do piloto
- `src/api/mock.ts` — dados de demonstração (Cravinhos)
- `src/hooks/queries.ts` — hooks react-query com fallback mock
- `src/pages/` — dashboard, pedidos, rotas (MapLibre), entregadores, login
