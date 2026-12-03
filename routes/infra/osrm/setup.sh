#!/usr/bin/env bash
# setup.sh — prepares regional OSM extract and OSRM data (map-matching).
#
# ⚠ STATUS 2026-11-22: BLOCKED by data source (none of the 3 work
# on this network right now):
#   1. Geofabrik: 404 even for files listed in index (only `brazil-latest`,
#      ~2 GB, and even that 404 — apparent issue on their end today);
#   2. API 0.6 /map: limit of 50k NODES per call — the western half of
#      the corridor (urban Ribeirão Preto) exceeds this easily;
#   3. Overpass + mirrors (.ch, osm.fr): blocked/empty on this network
#      (same behavior as "free public map APIs" session).
# WAYS TO UNBLOCK (any works, then run this script):
#   - wait for Geofabrik to normalize and run with URL=brazil-latest
#     (~2 GB, osmium crops the corridor);
#   - custom interactive extract at https://extract.bbbike.org (corridor polygon
#     → .osm.pbf via email/link, minutes) → save as data/regiao.osm.pbf and skip
#     straight to step [3/4].
# Map-matching is REFINEMENT (phase 2.5) — the raw GPX route already renders
# on the site map without this.
#
# Usage:
#   setup.sh --check    # prerequisites + plan, downloads NOTHING
#   setup.sh            # executes everything (idempotent by file presence)
#
# Exit codes: 0 ok · 2 missing prerequisite · 3 execution failure.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA="$DIR/data"
BBOX="-47.90,-21.80,-47.30,-21.05"   # west,south,east,north (Ribeirão⇄Jardinópolis)

CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

echo "PLAN (OSRM data for map-matching — Ribeirão/Cravinhos/Jardinópolis corridor):"
echo "  [1/4] download 2 halves of the corridor via OSM API 0.6 (Geofabrik 404 today)"
echo "  [2/4] osmium merge → regiao.osm.pbf (bbox $BBOX)"
echo "  [3/4] osrm-extract (car) + partition + customize"
echo "  [4/4] ready: docker compose up -d → http://127.0.0.1:6050"

missing=()
command -v docker >/dev/null || missing+=("docker")
if [ ${#missing[@]} -gt 0 ]; then
  echo "✗ missing prerequisite: ${missing[*]}"
  exit 2
fi

if [ "$CHECK" = 1 ]; then
  echo "✓ --check: docker ok; destination $DATA"
  [ -f "$DATA/regiao.osm.pbf" ] && echo "  (regiao.osm.pbf already exists — download/merge skipped)"
  exit 0
fi

mkdir -p "$DATA"

# Source: Direct OSM API 0.6 (Geofabrik was 404 on 2026-11-22, even
# for files listed in index; Overpass blocked on this network — see session
# "free public map APIs"). The /map route limit is 0.25°² per
# call: the corridor (0.45°²) is split into TWO halves WITHOUT overlap; objects
# crossing the seam appear in both (API returns full ways) and
# `osmium merge` collapses identical copies.
METADE_OESTE="bbox=-47.90,-21.80,-47.60,-21.05"   # 0.30°×0.75° = 0.225°² ✓
METADE_LESTE="bbox=-47.60,-21.80,-47.30,-21.05"   # idem ✓

if [ ! -f "$DATA/regiao.osm.pbf" ]; then
  echo "[1/4] downloading 2 corridor halves via API 0.6 (may take minutes)..."
  curl -fsSL --retry 3 --max-time 900 -A "rotaslocal-poc/0.1" \
    -o "$DATA/oeste.osm.xml" "https://api.openstreetmap.org/api/0.6/map?$METADE_OESTE"
  curl -fsSL --retry 3 --max-time 900 -A "rotaslocal-poc/0.1" \
    -o "$DATA/leste.osm.xml" "https://api.openstreetmap.org/api/0.6/map?$METADE_LESTE"
else
  echo "[1/4] regiao.osm.pbf already exists — skipping download"
fi

echo "[2/4] merging halves → regiao.osm.pbf (osmium collapses seam duplicates)..."
if [ ! -f "$DATA/regiao.osm.pbf" ]; then
  docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
    osmium merge --overwrite /data/oeste.osm.xml /data/leste.osm.xml -o /data/regiao.osm.pbf
  echo "  (half XMLs remain in $DATA — you can delete them to save disk space)"
else
  echo "  regiao.osm.pbf already exists — skipping"
fi

echo "[3/4] preparing OSRM (car)..."
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-extract -p /opt/car.lua /data/regiao.osm.pbf
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-partition /data/regiao.osrm
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-customize /data/regiao.osrm

echo "[4/4] ready. Start with: docker compose -f $(realpath "$DIR/compose.yaml") up -d"
echo "  test match: curl 'http://127.0.0.1:6050/match/v1/driving/-47.73,-21.34;-47.81,-21.18?overview=false'"
