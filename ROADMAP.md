# ROADMAP

Planned work for entregalocal, mined from `docs/architecture-concept.md` (roadmap +
decision log), module READMEs, and open TODOs in the docs. Checked items
are already done; everything else is genuinely open.

## In progress

Pilot-track items that are partially implemented and have a clear next step.

- [ ] **Driver app: real stops from the API.** The Android journey screen
      still feeds from mocks; wire `ApiClient.todayRoute` + rider login
      (SSO) so the app shows the actual planned route of the day.
      (~4–6h: login flow, DTO alignment, error states)
- [ ] **Persistent telemetry queue.** Batch upload queue on Android/iOS is
      in-memory; move to SQLDelight behind the existing `PointStore`
      interface so points survive process death. (~4–6h incl. tests)
- [ ] **Live mode via push.** "Someone is watching" rate boost currently
      expires with a local TTL (debug buttons on iOS); drive it from the
      dashboard via push/heartbeat so it works end-to-end. (~4h)
- [ ] **SSO flow: interactive browser validation.** Headless/stub OIDC
      tests pass, but the 2-click Authentik login in a real browser
      (login page → SSO → dashboard logged in) is still unvalidated
      (see `docs/authentik-dev.md`). (~1h)
- [ ] **Bus-track collection runs** (`routes/` phase 1). iOS logger app is
      ready; actual bus runs with real GPS tracks not yet recorded
      (protocol in `routes/docs/collection-protocol.md`). (~field time)

## Next up

- [ ] **Minimum delivery report** (MVP item 6 of `docs/architecture-concept.md` §7):
      deliveries/day, km per route, average delivery time, battery spent
      per journey — dashboard consumes telemetry that already exists.
      (~6–8h: aggregation endpoint + cards on the dashboard)
- [ ] **Per-edge time learning** (`EdgeTime`): the table is in the
      schema since day one but nothing writes/reads it yet. Start with
      global time-band factors (school rush 11:30–13:00) as multipliers
      over OSRM times, then per-edge once samples accumulate. (~8–12h)
- [ ] **Photo capture in the mobile apps.** Batch-by-photo (OCR →
      editable drafts → confirm) shipped on the web; replicate in the
      rider app with camera + on-device OCR feeding the same
      `/capture` pipeline. (~6–8h)
- [ ] **Proof of delivery**: photo/geofence check-in event attached to
      the order (`DeliveryEvent`) and shown on the tracking link.
      (~4–6h)
- [ ] **Push notifications for the merchant** (order status changes,
      rider arrivals). (~4h)
- [ ] **Billing for Routing-as-a-Service** (phase 2 of `docs/routes-api.md`):
      `ApiKey.totalUses` already accumulates usage; add plans, quota
      enforcement and a simple invoice report. (~8h)
- [ ] **Expansion graph** (phase 3): regional OSM graph for
      Serrana/Sertãozinho so routes leave the Cravinhos bbox. (~4h
      infra + build automation)

## Debt / quality

- [ ] **CI**: no GitHub Actions at all. Minimum: `pnpm -r build`, API jest
      suite, KMP `:shared:jvmTest` (runs on the host, no emulator). (~3–4h)
- [ ] **Lint/format config**: no ESLint/Prettier (or ktlint/detekt for
      Kotlin) anywhere in the monorepo. (~2–3h to add + fix findings)
- [ ] **API test coverage**: 5 spec files (Held-Karp, sweep, OCR parser,
      dispatch scenarios, public tracking). Untested: auth service/guards,
      tenant-ownership guard, integrations (API-key hashing/rate limit),
      routing service wiring. (~6–10h)
- [ ] **Rate limiter is in-memory** (single instance) — swap to Redis when
      more than one API instance exists. (~2h)
- [ ] **LGPD retention job**: policy says raw location tracks are kept
      30–90 days then purged; no job implements it yet (telemetry points
      and raw tracks). (~3h)
- [ ] **Stale docs cleanup**: `apps/web/README.md` still says login is a
      stub (SSO shipped); `docs/architecture-concept.md` §5 points to a
      `apps/mobile/src/lib/tracking.ts` that no longer exists (policy
      moved to `apps/mobile/shared/.../TrackingPolicy.kt`). (~1–2h)
- [ ] **`apps/api/package.json` says `"license": "UNLICENSED"`** while the
      repo is MIT — align metadata (and check `apps/web`, `apps/mobile`).
      (~0.5h)
- [ ] **Legacy lockfile**: `apps/api/pnpm-lock.yaml` is from the first
      commit and predates the single root lockfile — remove it. (~0.1h)
- [ ] **Large binaries tracked in git**: tesseract traineddata (~6MB),
      OSM city XML (2.3MB), pitch deck (1.4MB). Fine for now; consider
      Git LFS or regeneration-on-demand before the repo grows. (~1h)
- [ ] **ODbL attribution file**: map/graph/POI data derives from
      OpenStreetMap; add a NOTICE/credits file covering
      `docs/artifacts/` and generated graphs. (~0.5h)
- [ ] **Production deploy path**: dev compose only; no Dockerfile for the
      API/web, no deploy docs. (~4h when needed)
- [ ] **Embedded tracker prototype** (plan B, `docs/tracker-hardware.md`):
      open decisions on connectivity (2G vs offline-SD vs 4G) and
      ingestion format (batch/GPX vs MQTT). Parked unless the phone-only
      battery targets fail.

## Recently completed (context)

- [x] Order planning with real OSRM graph; multi-rider batch (sweep +
      2-opt) and exact Held-Karp (≤15 stops); routes always return to base.
- [x] Public customer tracking link (no install, position only
      on-the-way + consent).
- [x] API-key integrations (sha256-hashed keys, external order intake
      with geocoding + cache) and the `/api/v1` Routing-as-a-Service
      surface with rate limiting.
- [x] SSO via Authentik (OIDC authorization code) replacing
      password login; tenant onboarding on first login.
- [x] Store/driver product modes; batch-by-photo capture on the web
      (Tesseract pt-BR, pure parser, geocode retry).
- [x] Native-dual mobile (KMP shared policy with 12 host tests; Compose
      Android foreground-service tracking; SwiftUI iOS logger).
- [x] Dynamic dispatch decision (recharge detour A/B per rider) with
      OSRM + telemetry.
