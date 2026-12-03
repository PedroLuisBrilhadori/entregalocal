# Routing API (Routing-as-a-Service)

> Product (decision 2026-11-21): beyond the delivery SaaS, we sell **the map
> and router of Cravinhos via API** — real road network (self-hosted OSRM),
> geocoding with cache, and stop optimization (TSP). Buyers: other
> management systems, lottery shops, pharmacies, any local app needing
> distance/ETA/optimal order without setting up own infrastructure.

## Authentication

Header `X-API-Key` (same key as order integration; issuance via
`POST /empresas/:id/chaves-api`).

- Missing / invalid key → **401**
- Rate limit: **60 req/min** per key (sliding window) → 429/503
- Each call increments `ApiKey.usosTotal` (basis for usage billing —
  phase 2; `optimize` costs 2 units)

## Endpoints

### POST /api/v1/rota — distance, duration and geometry

```bash
curl -X POST http://localhost:3000/api/v1/rota \
  -H 'Content-Type: application/json' -H "X-API-Key: $KEY" \
  -d '{"waypoints":[{"lat":-21.3403,"lon":-47.7292},{"lat":-21.3341,"lon":-47.7359}]}'
# → { "distanciaM": 1318, "duracaoS": 209, "geometria": { "type": "LineString", "coordinates": [...24 pts] } }
```

### POST /api/v1/matriz — N×N durations (s)

Body: `{ "pontos": [{lat,lon}...2..50] }` → `{ "durations": [[0,...],...] }`.

### POST /api/v1/otimizar — send points, receive optimal order ⭐

```bash
curl -X POST http://localhost:3000/api/v1/otimizar \
  -H 'Content-Type: application/json' -H "X-API-Key: $KEY" \
  -d '{
    "origem":  {"lat":-21.3403,"lon":-47.7292},
    "paradas": [{"lat":-21.3341,"lon":-47.7359},{"lat":-21.3365,"lon":-47.7256},
                {"lat":-21.3482,"lon":-47.734},{"lat":-21.3332,"lon":-47.735}],
    "estrategia": "otima"
  }'
# → { "ordem": [1,2,0,3], "etasMin": [7,14,20,20], "duracaoTotalMin": 23,
#     "estrategia": "otima", "retornar": true }
```

- `ordem`: stop indices (0-based, in input order) in the optimal visit
  sequence
- `estrategia`: `"heuristica"` (NN+2-opt, unlimited) or `"otima"`
  (**exact Held-Karp**, ≤15 stops; above that falls back to heuristic)
- `retornar` (default `true`): trip closes at origin — `duracaoTotalMin`
  includes the final leg; ETAs always up to each stop

### GET /api/v1/geocode?q= — address → coordinates

Nominatim proxy with 30-day local cache (Cravinhos viewbox).
`GET /api/v1/geocode?q=Praca Cravinhos SP` → `[{label, lat, lon, tipo}]`.

## Degradation and Limits

- OSRM down (`infra/` profile `routing`): route/matrix/optimize endpoints
  respond with honest **503** — paid product doesn't fake answers
- Graph coverage: urban center bbox (`docs/mapa-cravinhos.md`); destinations
  outside the box return router error
- Rate limiter is in-memory (single instance); Redis when scaling

## Pricing (proposal, phase 2)

Volume plan: e.g. R$ 49/month with 5,000 units + R$ 0.01/extra unit
(route=1, optimize=2, geocode=1, matrix=1). `usosTotal` accumulates already.
