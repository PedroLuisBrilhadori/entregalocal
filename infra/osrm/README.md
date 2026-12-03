# OSRM — Cravinhos Routing Graph

Self-hosted routing (architecture concept §4): municipal OSM extract → OSRM car profile
→ `/route` and `/table` API on `:5001`.

```bash
# 1. generate graph (Geofabrik SP download + osmium extract + osrm contract)
bash infra/osrm/build-osrm-data.sh          # or --check to validate prerequisites only

# 2. start router (routing profile of compose)
docker compose -f infra/docker-compose.yml --profile routing up -d

# 3. healthcheck (route inside the city)
curl 'http://localhost:5001/route/v1/driving/-47.7292,-21.3403;-47.7195,-21.3490'
```

- Municipal polygon: `docs/artifacts/poly.json` (OSM relation 297946).
- Generated data lives in `infra/osrm/data/` (gitignored — regenerable).
- Without OSRM running, planning API falls back to euclidean distance
  (~40 km/h average) — sufficient for demo, not for production.
- Update graph: re-run script (Geofabrik updates ~daily; monthly rerun is
  enough for small town).
