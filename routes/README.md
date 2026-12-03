# routes/ — regional bus routes, stops, and vehicle positions

Module of **entregalocal** (monorepo — decision 2026-11-22: deliveries and routes share platform; see `docs/architecture-concept.md`). PoC for intermunicipal public transport (Rápido D'Oeste / Ribe Transporte): GPS tracks → route + stops → map per line at
[transit.example.com](https://transit.example.com) → (future) live vehicle positions and schedule optimization.

## Phases

| Phase | Description | Status |
|---|---|---|
| 1. Collection | Record route with the **iOS app** (tab "Register route") — custom logger; alternative: any GPX app | ▶ app ready (PoC); pending runs |
| 2. Processing | GPX track → route + stops (`scripts/ingest_track.py`) | ✅ tested with synthetic track |
| 3. Line Map | export → `onibus/site/geo/<line>.geojson` → Map tab | ✅ PoC live |
| 4. Live | Driver telemetry (TrackingPolicy from `apps/mobile/shared`) → position + ETA | ⬜ |
| 5. Optimization | Accumulated telemetry → real times/coverage → schedule adjustments | ⬜ |

## Pipeline (phase 2)

```bash
cd routes/

# 0) generate a synthetic track to test the pipeline (skipped if real GPX is present)
python3 scripts/generate_synthetic_track.py --check
python3 scripts/generate_synthetic_track.py

# 1) inspect a track (read-only: parse + real stats, nothing written)
python3 scripts/ingest_track.py tracks/raw/<file>.gpx --check

# 2) process → GeoJSON with route + stops + statistics
python3 scripts/ingest_track.py tracks/raw/<file>.gpx

# 3) export to the citizen site (Map tab)
python3 scripts/ingest_track.py tracks/raw/<file>.gpx \
  --export-bus ../onibus/site --line cravinhos --direction outbound
```

Output: `tracks/processed/<file>.geojson` (FeatureCollection: LineString `type=trace` + Points `type=stop` with duration, + `properties.stats`).

## Structure

```
docs/collection-protocol.md # how to record tracks (iOS app, naming convention)
scripts/                    # stdlib-only pipeline (no external dependencies)
tracks/raw/                 # raw GPX files (gitignored — personal location data)
tracks/processed/           # processed GeoJSONs (gitignored; export goes to onibus)
infra/osrm/                 # self-hosted OSRM for map-matching (refined phase 2)
```

## Privacy / Data Protection

Raw tracks are **personal location data** — kept locally (`tracks/raw`, gitignored). What becomes public is the aggregated data: line route and stop points (without identifying passengers or drivers). Future driver telemetry: explicit consent, raw trace retained 30–90 days, aggregates kept.
