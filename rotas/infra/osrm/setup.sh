#!/usr/bin/env bash
# setup.sh — prepara o extract OSM da região e o dado do OSRM (map-matching).
#
# Baixa o PBF de São Paulo da Geofabrik (~500 MB, 1ª vez), recorta a bbox do
# corredor Ribeirão Preto–Cravinhos–Jardinópolis com osmium (container) e roda
# a preparação do OSRM (extract/partition/customize). Depois: compose up -d.
#
# Uso:
#   setup.sh --check    # pré-requisitos + plano + tamanho do download, NADA baixa
#   setup.sh            # executa tudo (idempotente por presença dos arquivos)
#
# Exit codes: 0 ok · 2 pré-requisito ausente · 3 falha de execução.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA="$DIR/data"
PBF_SP="$DATA/sao-paulo-latest.osm.pbf"
BBOX="-47.90,-21.80,-47.30,-21.05"   # oeste,sul,leste,norte (Ribeirão⇄Jardinópolis)
URL="https://download.geofabrik.de/south-america/brazil/sao-paulo-latest.osm.pbf"

CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

echo "PLANO (OSRM data p/ map-matching — corredor Ribeirão/Cravinhos/Jardinópolis):"
echo "  [1/4] baixar PBF SP da Geofabrik (~500 MB, só se ausente)"
echo "  [2/4] recortar bbox $BBOX com osmium (container docker)"
echo "  [3/4] osrm-extract (car) + partition + customize"
echo "  [4/4] pronto: docker compose up -d → http://127.0.0.1:6050"

falta=()
command -v docker >/dev/null || falta+=("docker")
if [ ${#falta[@]} -gt 0 ]; then
  echo "✗ pré-requisito ausente: ${falta[*]}"
  exit 2
fi

if [ "$CHECK" = 1 ]; then
  echo "✓ --check: docker ok; destino $DATA"
  [ -f "$PBF_SP" ] && echo "  (PBF já existe localmente — download pulo)" || true
  exit 0
fi

mkdir -p "$DATA"
if [ ! -f "$PBF_SP" ]; then
  echo "[1/4] baixando PBF…"
  curl -fL --retry 3 -o "$PBF_SP.tmp" "$URL"
  mv "$PBF_SP.tmp" "$PBF_SP"
else
  echo "[1/4] PBF já existe — pulando download"
fi

echo "[2/4] recortando bbox…"
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osmium extract --bbox "$BBOX" -o /data/regiao.osm.pbf /data/sao-paulo-latest.osm.pbf

echo "[3/4] preparando OSRM (car)…"
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-extract -p /opt/car.lua /data/regiao.osm.pbf
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-partition /data/regiao.osrm
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-customize /data/regiao.osrm

echo "[4/4] pronto. Suba com: docker compose -f $(realpath "$DIR/compose.yaml") up -d"
echo "  match de teste: curl 'http://127.0.0.1:6050/match/v1/driving/-47.73,-21.34;-47.81,-21.18?overview=false'"
