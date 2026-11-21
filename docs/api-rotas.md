# API de Rotas (Routing-as-a-Service)

> Produto (decisão 2026-11-21): além do SaaS de entregas, vendemos **o mapa
> e o roteador de Cravinhos via API** — malha viária real (OSRM self-hosted),
> geocoding com cache e otimização de paradas (TSP). Quem compra: outros
> sistemas de gestão, lotéricas, farmácias, qualquer app local que precise
> de distância/ETA/ordem-ótima sem montar infra própria.

## Autenticação

Header `X-API-Key` (mesma chave da integração de pedidos; emissão via
`POST /empresas/:id/chaves-api`).

- Sem chave / inválida → **401**
- Rate limit: **60 req/min** por chave (janela deslizante) → 429/503
- Cada chamada incrementa `ApiKey.usosTotal` (base do faturamento por uso —
  fase 2; `otimizar` custa 2 unidades)

## Endpoints

### POST /api/v1/rota — distância, duração e geometria

```bash
curl -X POST http://localhost:3000/api/v1/rota \
  -H 'Content-Type: application/json' -H "X-API-Key: $KEY" \
  -d '{"waypoints":[{"lat":-21.3403,"lon":-47.7292},{"lat":-21.3341,"lon":-47.7359}]}'
# → { "distanciaM": 1318, "duracaoS": 209, "geometria": { "type": "LineString", "coordinates": [...24 pts] } }
```

### POST /api/v1/matriz — N×N durações (s)

Body: `{ "pontos": [{lat,lon}...2..50] }` → `{ "durations": [[0,...],...] }`.

### POST /api/v1/otimizar — mande os pontos, receba a ordem ótima ⭐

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

- `ordem`: índices das paradas (0-based, na ordem em que entraram) na
  sequência ótima de visita
- `estrategia`: `"heuristica"` (NN+2-opt, ilimitado) ou `"otima"`
  (**Held-Karp exato**, ≤15 paradas; acima disso cai na heurística)
- `retornar` (default `true`): jornada fecha na origem — `duracaoTotalMin`
  inclui a perna final; ETAs sempre até cada parada

### GET /api/v1/geocode?q= — endereço → coordenadas

Proxy Nominatim com cache local de 30 dias (viewbox de Cravinhos).
`GET /api/v1/geocode?q=Praça Cravinhos SP` → `[{label, lat, lon, tipo}]`.

## Degradação e limites

- Sem OSRM no ar (`infra/` profile `routing`): endpoints de rota/matriz/otimizar
  respondem **503** honesto — produto pago não inventa resposta
- Cobertura do grafo: bbox da sede urbana (docs/mapa-cravinhos.md); destinos
  fora do box retornam erro do roteador
- Rate limiter é em memória (uma instância); Redis quando escalar

## Preço (proposta, fase 2)

Plano por volume: ex. R$ 49/mês com 5.000 unidades + R$ 0,01/unidade
excedente (rota=1, otimizar=2, geocode=1, matriz=1). `usosTotal` já acumula.
