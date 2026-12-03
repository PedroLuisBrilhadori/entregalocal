# AGENTS.md — entregalocal

Local delivery platform (Cravinhos/SP pilot): API + web dashboard + rider
app + OSRM routing. Own repository inside the `projetos/` workspace — code
commits happen HERE, never in the workspace root.

## Golden Rules

1. **Rider battery life is a Level 0 requirement.** Any mobile app change
   affecting location/radio/wake lock must follow `docs/concepcao.md` §
   economic tracking. Goals: <3–4%/h on active route, <1%/h idle. When in
   doubt, measure (telemetry already carries battery level).
2. **Multi-tenant from day 1**: every business entity has `empresaId`; every
   read query filters by it. No "I'll isolate it later".
3. **Do not invent payloads on the front end** (same rule as workspace): API
   DTOs in `apps/api/src/modules/<mod>/dtos/` are the source; web/mobile
   consumers use `apps/*/src/api/`.
4. Privacy/LGPD: location is sensitive data. Explicit rider consent
   (`Entregador.consentimentoLocalizacao`); short retention for raw tracks
   (see conception). Never log coordinates in plain text.

## Map

| Path | Role |
|---|---|
| `apps/api/src/database/entities/` | TypeORM entities — domain source of truth |
| `apps/api/src/modules/<mod>/dtos/` | Input/output DTOs (front-end contract) |
| `apps/api/src/modules/roteirizacao/` | OSRM client + stop sequencing |
| `apps/mobile/shared/` | KMP: pure tracking policy + domain + Ktor API client (see `docs/decisao-mobile-kmp.md`) |
| `apps/mobile/shared/.../TrackingPolicy.kt` | Economic tracking state machine (DO NOT edit without re-reading conception §5) |
| `infra/docker-compose.yml` | Postgres/PostGIS (:5436) + OSRM (:5001, profile `routing`) |
| `infra/osrm/` | Cravinhos graph build from OSM |
| `rotas/` | Bus module (PoC): GPS tracks pipeline → shape/stops for a transit site + collection protocol; custom logger in iOS app ("Route" tab) |
| `docs/concepcao.md` | Master product document (domain, battery, roadmap) |
| `docs/hardware-rastreador.md` | Embedded tracker hardware research (bus/delivery sources, open decisions) |
| `docs/artefatos/` | City map, municipal polygon |

## Commands

```bash
# API (inside apps/api)
pnpm dev               # nest start --watch :3000
pnpm migration:generate    # diff entities → migration (requires running DB)
pnpm migration:run
pnpm unit              # jest

# Web (apps/web)
pnpm dev               # vite :5173
pnpm build

# Mobile (apps/mobile)
npx expo start         # no local install yet? see app README

# Infra
docker compose -f infra/docker-compose.yml up -d
bash infra/osrm/build-osrm-data.sh   # generates Cravinhos OSRM graph
```

## Conventions

- Node + pnpm; monorepo with `pnpm-workspace.yaml` (apps/api, apps/web,
  apps/mobile). Shared infra at repo root.
- API: NestJS 11, TypeORM (postgres), validation with class-validator.
  Migrations always (never `synchronize`).
- Web: React + Vite + Tailwind + MapLibre. Server state:
  @tanstack/react-query.
- Mobile: dual-native KMP (decision 2026-11-21) — pure Kotlin shared
  (testable policy in commonTest) + Compose on Android; iOS phase 2 with
  SwiftUI consuming the shared framework. No JS bridge.
- Commits: conventional (`feat:`, `fix:`, `docs:`, `chore:`), with English
  or Portuguese in body when helpful.

## Map/Geographic Data Source

OpenStreetMap (ODbL). Cravinhos network and municipal polygon are in
`docs/artefatos/` with regeneration procedure in `docs/mapa-cravinhos.md`.
Note: Overpass and mirrors are blocked in some restricted environments — use direct
API 0.6 (`api.openstreetmap.org/api/0.6/map`), which works.
