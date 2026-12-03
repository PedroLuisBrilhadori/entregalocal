# Conception — entregalocal

> Master product document. New decisions are added here with dates.

## 1. Problem and Product

Small merchants in **Cravinhos/SP, Brazil** who have their own delivery riders
lack routing and tracking tools — delivering ad-hoc, wasting fuel and time,
while end customers have no ETA. Competitors (Rappi/iFood) aggregate stores
but do not serve "the store with its own rider".

**Product**: Multi-tenant SaaS where the merchant registers orders, builds
optimized rider routes, tracks delivery live, and the end customer follows
everything via link, without installing anything. Small town is an
advantage: entire road graph (377 km, ~1116 ways) fits in memory;
self-hosted routing is cheap; and accumulated telemetry becomes a local
competitive advantage (real times per edge/hour that no national player has).

## 2. Actors

| Actor | Surface | What they do |
|---|---|---|
| Merchant (owner/manager) | web dashboard | registers orders, builds/tracks routes, reports |
| Rider | Android app (iOS later) | daily journey, ordered route, stop check-in, proof of delivery |
| End customer | **web link, no app** | "where is my order" |
| Platform (us) | internal admin | company onboarding, billing (later) |

## 3. Domain (Entities)

| Entity | Essential Fields | Notes |
|---|---|---|
| `Empresa` (tenant) | name, slug, cnpj, address/lat-lon, active | self-service signup, trial |
| `Entregador` | empresaId, name, phone, vehicle, status, **consentimentoLocalizacao** | status: offline/available/on_route |
| `ClienteFinal` | name, phone, address (lat-lon + alias) | local geocoding cache grows with usage |
| `Pedido` | empresaId, client, address, amount to collect, window, status | status: created→assigned→collected→on_the_way→delivered/failed |
| `Rota` | empresaId, entregadorId, date, status | the daily "backpack" |
| `RotaParada` | rotaId, pedidoId, order, ETA | optimized sequence |
| `EventoEntrega` | pedidoId, type, at, lat-lon, payload | audit trail + proof |
| `TelemetriaPonto` | entregadorId, rotaId?, lat-lon, speed, **nivelBateria**, accuracy, capturedAt | arrives in **batch** |
| `TempoAresta` | edge, timeSlot, averageTimeS, samples | "learns with usage" — recalibrates router weights |

Multi-tenant rule: **every** business entity carries `empresaId`; every query
filters by it. Exception: `TempoAresta` is global (network benefit across
companies).

## 4. Routing

1. **Graph**: municipal OSM extract (polygon in `artefatos/poly.json`) →
   self-hosted OSRM (docker, `infra/osrm/`), car profile.
2. **Time matrix**: OSRM `/table` between stops → sequencing with
   nearest-neighbor + 2-opt (sufficient for 5–15 stops). OR-Tools only if it
   grows (multi-rider in same batch).
3. **Learning with usage**: telemetry → real time per edge × time slot →
   multiplicative factor over OSRM time (starts global by slot: school rush
   11:30–13:00, rain, etc.; refines per edge when enough samples exist).
   ETAs and routes improve automatically — the local moat.

## 5. Economic Tracking (Level 0 Requirement)

**Principle**: battery is spent by GPS + radio + wake locks. The goal is to
eliminate all three. Product rule: no feature enters the rider app without
passing this section.

### Tracking State Machine (implemented in `apps/mobile/src/lib/tracking.ts`)

| State | Trigger | GPS | Rate | Upload |
|---|---|---|---|---|
| `parado` | stop in progress / waiting | **off** | 0 (geofence handles it) | events only |
| `em_movimento` | activity recognition: vehicle | on | 1 pt / 15–30 s | batch 2–5 min |
| `ao_vivo` | someone watching (dashboard/client) | on | 1 pt / 5 s | immediate, **short TTL** (e.g. 90 s without renewal → back to batch) |
| `reserva` | battery < 20% | on | 1 pt / 60 s | batch |

Complementary rules:

1. **Activity recognition first** (accelerometer is ~free): turns on GPS only
   when vehicle movement is detected.
2. **Fused Location Provider** (Android) / significant location changes (iOS).
   Never raw GPS.
3. **Geofence at stops** (radius ~100 m): OS wakes app on arrival, zero
   polling.
4. **Batch upload**: points in local queue (SQLite), upload every 2–5 min or
   on lifecycle event (arrived/delivered). Never request per point.
5. **Live on demand**: dashboard/customer link requests live mode; high rate
   only while spectator is present (heartbeat renewal; expires).
6. **Foreground service only during journey** (Android transparency +
   reliability), killed at end of shift. Map renders only in foreground.
7. Lightweight app: small bundle, zero heavy analytics SDK, offline-first.

**Measurable goal**: <3–4%/h on active route; <1%/h idle. Telemetry already
collects `nivelBateria` — the number becomes a sales argument (battery report
per journey on dashboard).

### Privacy / LGPD

Location = sensitive data. Explicit rider consent with timestamp; raw track
retained 30–90 days; aggregates (`TempoAresta`) remain; deletion on request.
Never log coordinates in plain text.

## 6. Surfaces and Stack

| Surface | Stack | Order |
|---|---|---|
| API | NestJS 11 + TypeORM + Postgres/PostGIS (docker :5436) | now |
| Dashboard | React + Vite + Tailwind + MapLibre (OpenFreeMap tiles) | now |
| Rider app | **dual-native KMP** (see `decisao-mobile-kmp.md`): shared Kotlin (pure tracking policy + Ktor) + Compose on Android; SwiftUI on iOS in phase 3 | now (Android) |
| End customer link | public web page (no login for tracking) | phase 2 |
| Routing | OSRM docker (:5001) + Cravinhos graph | now (infra) |
| Admin/billing | after MVP | phase 3 |

## 7. Roadmap

**MVP (validate with 2–3 Cravinhos merchants)**
1. Company + order registration (manual) — API + dashboard ✅ (2026-11-21)
2. Rider app: journey, ordered route, stop check-in, batch tracking ✅ policy ready (12 tests); real native collection underway (foreground service + FusedLocation)
3. OSRM routing ✅ (2026-11-21) — real city graph (:5001, CH), `/planejar` NN+2-opt, `/planejar-lote` multi-rider sweep and `estrategia: 'otima'` (Held-Karp ≤15 stops); GET company routes
4. Integrations ✅ (2026-11-21) — API key per company (sha256), `POST /integracoes/v1/pedidos` with automatic geocoding (Nominatim+cache 30d)
5. End customer tracking link — in progress (2026-11-21)
6. Minimum report: deliveries/day, km, average time, battery spent

**Phase 2**: time slot learning (`TempoAresta` already in schema); photo
proof; push notifications for merchant; live mode via push (today TTL is
app-local).

**Phase 3**: delivery/subscription billing, expansion to Serrana/Sertãozinho
(regional graph), iOS, OR-Tools if hard constraints (time windows/capacity).

## 7-bis. Product Modes and Photo Capture (2026-11-21, maintainer)

**One product, two lenses** — same APIs (orders, routes, planning, telemetry,
tracking link), **distinct layouts per mode**:

| | `store` mode | `driver` mode |
|---|---|---|
| Who | merchant with own delivery riders | marketplace delivery drivers (iFood/Rappi/Loggi) |
| Order intake | manual, API integration, photo | **BATCH PHOTO → OCR → addresses** |
| Route | plans for store riders | plans for SELF (own driver, 1 click) |
| Web | full dashboard | "My day": capture batch, my route |
| Pricing | monthly | **daily and weekly** (+ free trial) — variable income |

Implemented: `Empresa.modo` + `planoTipo/planoValidoAte` (daily = until 23:59;
weekly = +7d) · `captura` module (base64 photo → local pt-BR tesseract
[tessdata_fast in repo, zero cost/photo] → pure parser `extrairEntregas`
[6 tests] → geocode with variant retry → editable drafts → confirm creates
orders + route in 1 click). Privacy: photo is NOT persisted (tmp always
removed). Mobile app: camera + on-device ML Kit is next step (`/captura` API
accepts the same pipeline from text).

## 8. Recorded Decisions

- 2026-11-21 — name `entregalocal` (city-agnostic, expandable).
- 2026-11-21 — Android first (interior rider audience); iOS in phase 3.
- 2026-11-21 — self-hosted OSRM with custom extract; OpenFreeMap tiles (no
  key) in MapLibre.
- 2026-11-21 — battery posture: %/h goals are acceptance criteria for any
  mobile app PR.
- 2026-11-21 — **mobile = dual-native UI KMP** (Compose/SwiftUI), no JS
  bridge or UI engine — battery requirement demands low-level platform APIs
  (`decisao-mobile-kmp.md`). Replaced initial Expo skeleton.
- 2026-11-21 — routing with TWO selectable strategies per request
  (`estrategia: heuristica|otima`): NN+2-opt and exact Held-Karp (≤15 stops).
  Maintainer decision: develop both and compare with real map.
- 2026-11-21 — OSRM feeds from versioned city XML in repo
  (`docs/artefatos/osm-cidade.xml`); Geofabrik without SP extract and blocked
  network in some environments (see `infra/osrm/build-osrm-data.sh`).
- 2026-11-21 — **every route ends with return to base** (maintainer).
  Sequencing operates in CYCLE (2-opt and Held-Karp); `duracaoMin` includes
  final leg; `Rota.retornoMin` stores return leg for dashboard.
- 2026-11-21 — **dynamic dispatch (reload decision)**: when an order is ready
  at base, `POST /despacho/avaliar-recarga` compares per rider scenario A (order
  waits for natural return) vs B (detour to base before backpack finishes),
  with real OSRM, telemetry as position, and delay to promised ETAs in score
  (`modules/despacho/`).
- 2026-11-21 — **store|driver modes**: same product, distinct layouts, shared
  APIs; marketplace driver captures batch via PHOTO (local tesseract OCR) and
  routes for self; daily/weekly plan (see §7-bis).
- 2026-11-21 — **Routing-as-a-Service**: map + router + TSP become API
  product (`/api/v1/rota|matriz|otimizar|geocode`, X-API-Key, rate limit
  60/min, usage billed per call) — see `docs/api-rotas.md`. Second revenue
  line besides SaaS.
