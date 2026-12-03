#!/usr/bin/env bash
# Generates the OSRM routing graph for Cravinhos/SP from OSM.
#
# PRIMARY source: docs/artefatos/osm-cidade.xml (OSM API 0.6 XML already
# versioned in repo — see docs/mapa-cravinhos.md). Geofabrik has NO SP extract
# (only Brazil ~2GB) and osmium ghcr.io is blocked in some environments;
# osrm-extract from official image (Docker Hub) reads .osm XML directly.
#
# Coverage: urban center bbox (-47.770,-21.375,-47.690,-21.305). Routes
# for destinations outside this box do not resolve — for the entire municipality,
# regenerate XML with full bbox (docs/mapa-cravinhos.md) or use
# --completo (downloads Brazil, ~2GB, slow).
#
# Usage:
#   bash infra/osrm/build-osrm-data.sh             # city (default)
#   bash infra/osrm/build-osrm-data.sh --check     # validate prerequisites only
#   bash infra/osrm/build-osrm-data.sh --completo  # entire Brazil (~2GB)
#
# Steps: [1/3] source (repo XML OR Geofabrik download with --completo)
#        [2/3] osrm-extract + osrm-contract (CH — compose algorithm)
#        [3/3] how to start
#
# Exit codes: 0 ok · 1 missing prerequisite · 2 step failure
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DATA_DIR="${REPO_ROOT}/infra/osrm/data"
XML_CIDADE="${REPO_ROOT}/docs/artefatos/osm-cidade.xml"
OSRM_IMG="osrm/osrm-backend:v5.25.0"

MODE="${1:-}"

# --- read-only mode (--check): validates without creating/downloading anything ---
if [[ "$MODE" == "--check" ]]; then
  fail=0
  command -v docker >/dev/null || { echo "MISSING: docker"; fail=1; }
  [[ -f "$XML_CIDADE" ]] || { echo "MISSING: $XML_CIDADE"; fail=1; }
  docker image inspect "$OSRM_IMG" >/dev/null 2>&1 \
    || echo "NOTICE: image $OSRM_IMG not local (docker pull will be required)"
  [[ $fail -eq 1 ]] && exit 1
  echo "check OK: docker available, city XML present."
  [[ -f "$DATA_DIR/cravinhos.osrm" ]] \
    && echo "graph already exists: $DATA_DIR/cravinhos.osrm" \
    || echo "graph not yet built"
  exit 0
fi

# --- prerequisites ----------------------------------------------------------
command -v docker >/dev/null || { echo "ERROR: docker required" >&2; exit 1; }
mkdir -p "$DATA_DIR"

if [[ "$MODE" == "--completo" ]]; then
  echo "PLAN (--completo):"
  echo "  [1/3] download brazil-latest.osm.pbf (Geofabrik, ~2GB)"
  echo "  [2/3] osrm-extract + osrm-contract"
  echo "  [3/3] how to start"
  PBF="$DATA_DIR/brazil-latest.osm.pbf"
  if [[ ! -f "$PBF" ]]; then
    curl -fL --retry 3 -o "$PBF" \
      "https://download.geofabrik.de/south-america/brazil/brazil-latest.osm.pbf" \
      || { echo "ERROR in Geofabrik download" >&2; exit 2; }
  fi
  ENTRADA="$PBF"
else
  echo "PLAN (city):"
  echo "  [1/3] source: $XML_CIDADE"
  echo "  [2/3] osrm-extract + osrm-contract (CH)"
  echo "  [3/3] how to start"
  [[ -f "$XML_CIDADE" ]] || { echo "ERROR: $XML_CIDADE missing (see docs/mapa-cravinhos.md)" >&2; exit 1; }
  cp "$XML_CIDADE" "$DATA_DIR/cravinhos.osm"
  ENTRADA="/data/cravinhos.osm"
fi

echo "[2/3] osrm-extract + osrm-contract..."
docker run --rm -v "$DATA_DIR":/data "$OSRM_IMG" osrm-extract -p /opt/car.lua "$ENTRADA" \
  || { echo "ERROR in osrm-extract" >&2; exit 2; }
docker run --rm -v "$DATA_DIR":/data "$OSRM_IMG" osrm-contract /data/cravinhos.osrm \
  || { echo "ERROR in osrm-contract" >&2; exit 2; }

echo "[3/3] done. Start the router (CH algorithm):"
echo "  docker compose -f infra/docker-compose.yml --profile routing up -d"
echo "  health: curl 'http://localhost:5001/route/v1/driving/-47.7292,-21.3403;-47.7195,-21.3490?overview=false'"
