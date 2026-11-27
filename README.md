# entregalocal

Local delivery platform for small merchants that run their own delivery
riders — pilot in **Cravinhos/SP, Brazil**. Merchants register orders,
plan optimized routes on a real city map, and follow deliveries live; the
end customer tracks their order through a public web link, without
installing anything.

## What it does

- **Merchant dashboard** (`apps/web`): orders, riders, routes and live map;
  order intake by hand, by API key integration, or by **photo of a delivery
  batch** (on-device OCR with Tesseract, pt-BR). Two product modes:
  `store` (merchant planning for their own riders) and `driver`
  (marketplace drivers planning for themselves, with daily/weekly plans).
- **Rider tracking** (`apps/mobile`): Android (Compose) and iOS (SwiftUI)
  apps sharing a Kotlin Multiplatform core. The tracking policy is built
  around battery economy — geofences at stops, activity recognition,
  batch uploads, high rate only while someone is watching. Goals:
  <3–4%/h battery on an active route, <1%/h idle.
- **Routing**: self-hosted OSRM on a real OSM graph of the city. Stop
  sequencing with nearest-neighbor + 2-opt heuristics or exact Held-Karp
  (up to 15 stops); multi-rider batch planning; routes always close with
  a return leg to the base. A `/api/v1` **Routing-as-a-Service** surface
  (route, matrix, optimize, geocode) with API keys and rate limiting is
  documented in `docs/api-rotas.md`.
- **Customer link**: a public page (no login) shows the rider position
  only while the order is on its way, with the customer's consent.
- **`rotas/`** is a proof-of-concept module applying the same tracking
  stack to intercity bus lines (GPS tracks → line shape + stops for a
  transit site).

## Who it's for

Small merchants in interior cities (bakeries, pharmacies, restaurants)
that have their own motoboy and today dispatch by WhatsApp and intuition;
and marketplace delivery drivers who receive paper/photo batch lists and
want their day organized. See `docs/concepcao.md` for the product thesis
(Portuguese).

## Stack

| Piece | Stack |
|---|---|
| API | NestJS 11, TypeORM, PostgreSQL + PostGIS, class-validator |
| Web | React 19, Vite, TypeScript, Tailwind CSS v4, MapLibre (OpenFreeMap tiles), TanStack Query |
| Mobile | Kotlin Multiplatform (`shared`: tracking policy, DTOs, Ktor client) + Jetpack Compose (Android) + SwiftUI (iOS) |
| Routing | OSRM (docker, CH profile) on a versioned OSM extract of Cravinhos |
| OCR | Tesseract (pt-BR, `tessdata_fast` in repo), pure parser with unit tests |
| Auth | OIDC SSO via Authentik (dev instance in `infra/authentik/`) |
| Infra | Docker Compose (Postgres/PostGIS + OSRM), pnpm workspace |

## Running it (dev)

Requirements: Node + pnpm, Docker.

```bash
# 1. Postgres/PostGIS on :5436 (and OSRM on :5001 with --profile routing,
#    after building the graph once: bash infra/osrm/build-osrm-data.sh)
docker compose -f infra/docker-compose.yml up -d

# 2. API → http://localhost:3000
cd apps/api && pnpm install && pnpm migration:run && pnpm dev

# 3. Web dashboard → http://localhost:5173
cd apps/web && pnpm install && pnpm dev

# 4. Mobile (rider app, Gradle root is apps/mobile/)
cd apps/mobile && ./gradlew :android:assembleDebug   # or open in Android Studio

# Demo data (fictional store, riders and orders)
cd apps/api && pnpm seed
```

Copy `apps/api/.env.example` → `apps/api/.env` and
`apps/web/.env.example` → `apps/web/.env.local` before starting.
Without OSRM, routing falls back to euclidean distance (demo mode);
without the API, the dashboard falls back to fictional demo data.

## Where data lives

- **Business data** (companies, orders, riders, routes, telemetry) in the
  Postgres/PostGIS volume under `infra/pgdata/` (port 5436).
- **Raw GPS tracks** (`rotas/tracks/raw/`) are personal location data
  (LGPD) and stay local only — gitignored, never committed. Same policy
  for processed tracks.
- **The city graph** (`infra/osrm/data/`) is generated from the versioned
  OSM extract in `docs/artefatos/osm-cidade.xml`; regeneration steps in
  `docs/mapa-cravinhos.md`.
- **Map and POI data derived from OpenStreetMap** are ODbL-licensed;
  attribution required if you reuse them.
- **Seed/demo data** (`apps/api/src/database/seed.ts`) is entirely
  fictional (demo store "Padaria Pão Quente", invented customers).

## Docs

- `docs/concepcao.md` — master product document: domain, battery
  constraints, LGPD posture, decision log (Portuguese).
- `docs/api-rotas.md` — Routing-as-a-Service API reference.
- `docs/decisao-mobile-kmp.md` — why mobile is native-dual KMP.
- `docs/authentik-dev.md` — local SSO dev setup and gotchas.
- `ROADMAP.md` — planned work.

## License

[MIT](./LICENSE)
