# entregalocal

Plataforma de entregas locais para pequenos comércios com motoboy próprio —
piloto em **Cravinhos/SP**.

- **apps/api** — NestJS 11 + TypeORM + Postgres/PostGIS. Domínio: empresas,
  entregadores, pedidos, rotas, telemetria.
- **apps/web** — dashboard do comerciante (React + Vite + MapLibre).
- **apps/mobile** — app do motoboy (Expo/React Native) com rastreio
  econômico de bateria.
- **infra/** — docker compose (Postgres + OSRM) e build do grafo de
  roteamento de Cravinhos a partir do OSM.
- **docs/** — concepção, mapa da cidade e artefatos da sessão de ideia
  (áudio + transcript).

## Desenvolvimento

```bash
# infra (Postgres/PostGIS na :5436)
docker compose -f infra/docker-compose.yml up -d

# API  → http://localhost:3000
cd apps/api && pnpm install && pnpm migration:run && pnpm dev

# Web   → http://localhost:5173
cd apps/web && pnpm install && pnpm dev

# Mobile (app do motoboy)
cd apps/mobile && pnpm install && npx expo start
```

Roteamento (OSRM): ver `infra/osrm/README.md` — gera o grafo da cidade a
partir do polígono do município em `docs/artefatos/poly.json`.

Mapa da cidade: `docs/artefatos/cravinhos-mapa.png` (malha OSM completa —
como regenerar em `docs/mapa-cravinhos.md`).

## Princípios de produto

1. **Bateria do motoboy é requisito de nível 0** — ver
   `docs/concepcao.md` § rastreio. Nenhum recurso entra no app que quebre
   as metas (<3–4%/h em rota, <1%/h em espera).
2. Multi-empresa desde o dia 1 (`tenant_id` em tudo).
3. Rotas melhoram com o uso: telemetria → tempos reais por aresta/horário.
4. Cliente final acompanha **sem instalar nada** (link web).
