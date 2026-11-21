#!/usr/bin/env bash
# Gera o grafo OSRM do município de Cravinhos/SP a partir do OSM.
#
# Uso:
#   bash infra/osrm/build-osrm-data.sh          # executa tudo (download + build)
#   bash infra/osrm/build-osrm-data.sh --check  # só valida pré-requisitos (read-only)
#
# Passos: [1/4] baixa sao-paulo-latest.osm.pbf (Geofabrik)
#         [2/4] extrai o polígono do município (osmium via docker)
#         [3/4] osrm-extract + osrm-contract (docker osrm-backend)
#         [4/4] instrui a subir o compose com --profile routing
#
# Exit codes: 0 ok · 1 pré-requisito ausente · 2 falha de passo
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DATA_DIR="${REPO_ROOT}/infra/osrm/data"
POLY="${REPO_ROOT}/docs/artefatos/poly.json"
GEOFABRIK="https://download.geofabrik.de/south-america/brazil/sudeste/sao-paulo-latest.osm.pbf"

# --- modo read-only (--check): valida sem baixar/criar nada -----------
if [[ "${1:-}" == "--check" ]]; then
  fail=0
  command -v docker >/dev/null || { echo "FALTA: docker"; fail=1; }
  [[ -f "$POLY" ]] || { echo "FALTA: $POLY"; fail=1; }
  curl -sI --max-time 10 "$GEOFABRIK" | head -1 | grep -q 200 \
    || echo "AVISO: Geofabrik não respondeu ao HEAD (rede?)"
  if [[ $fail -eq 1 ]]; then exit 1; fi
  echo "check OK: docker disponível, polígono presente."
  [[ -f "$DATA_DIR/cravinhos.osrm" ]] \
    && echo "grafo já existe em $DATA_DIR/cravinhos.osrm" \
    || echo "grafo ainda não construído"
  exit 0
fi

# --- pré-requisitos ----------------------------------------------------
[[ -f "$POLY" ]] || { echo "ERRO: polígono ausente: $POLY" >&2; exit 1; }
command -v docker >/dev/null || { echo "ERRO: docker necessário" >&2; exit 1; }
mkdir -p "$DATA_DIR"

echo "PLANO:"
echo "  [1/4] download ${GEOFABRIK##*/} (Geofabrik, ~100-300MB)"
echo "  [2/4] extract do município pelo polígono (osmium dockerizado)"
echo "  [3/4] osrm-extract + osrm-contract (car profile)"
echo "  [4/4] como usar: compose --profile routing"

PBF="$DATA_DIR/sao-paulo-latest.osm.pbf"
echo "[1/4] baixando Geofabrik SP..."
if [[ -f "$PBF" ]]; then
  echo "      já existe, pulando download: $PBF"
else
  curl -fL --retry 3 -o "$PBF" "$GEOFABRIK" || { echo "ERRO no download" >&2; exit 2; }
fi

echo "[2/4] extraindo Cravinhos pelo polígono..."
docker run --rm -v "$DATA_DIR":/data -v "$POLY":/poly.json:ro \
  ghcr.io/osmcode/osmium-tool:latest \
  osmium extract -p /poly.json --overwrite -o /data/cravinhos.osm.pbf /data/sao-paulo-latest.osm.pbf \
  || { echo "ERRO no osmium extract" >&2; exit 2; }

echo "[3/4] osrm-extract + osrm-contract..."
docker run --rm -v "$DATA_DIR":/data osrm/osrm-backend:v5.27.1 osrm-extract \
  -p /opt/car.lua /data/cravinhos.osm.pbf || { echo "ERRO no osrm-extract" >&2; exit 2; }
docker run --rm -v "$DATA_DIR":/data osrm/osrm-backend:v5.27.1 osrm-contract \
  /data/cravinhos.osrm || { echo "ERRO no osrm-contract" >&2; exit 2; }

echo "[4/4] pronto. Suba o roteador com:"
echo "  docker compose -f infra/docker-compose.yml --profile routing up -d"
echo "  health: curl http://localhost:5001/route/v1/driving/-47.73,-21.34;-47.72,-21.33"
