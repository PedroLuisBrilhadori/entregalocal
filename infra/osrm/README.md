# OSRM — grafo de roteamento de Cravinhos

Roteamento self-hosted (concepção §4): extract OSM do município →
OSRM car profile → API `/route` e `/table` em `:5001`.

```bash
# 1. gerar o grafo (download Geofabrik SP + osmium extract + osrm contract)
bash infra/osrm/build-osrm-data.sh          # ou --check p/ só validar pré-requisitos

# 2. subir o roteador (profile routing do compose)
docker compose -f infra/docker-compose.yml --profile routing up -d

# 3. healthcheck (rota dentro da cidade)
curl 'http://localhost:5001/route/v1/driving/-47.7292,-21.3403;-47.7195,-21.3490'
```

- Polígono do município: `docs/artefatos/poly.json` (relation OSM 297946).
- Dados gerados ficam em `infra/osrm/data/` (gitignored — regeneráveis).
- Sem o OSRM no ar, a API de planejamento cai em distância euclidiana
  (~40 km/h média) — suficiente para demo, não para produção.
- Atualizar o gravo: rerodar o script (Geofabrik atualiza ~diário; rerun
  mensal basta para cidade pequena).
