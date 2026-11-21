#!/usr/bin/env bash
# Gera o grafo OSRM de Cravinhos/SP a partir do OSM.
#
# Fonte PRIMÁRIA: docs/artefatos/osm-cidade.xml (XML da API 0.6 do OSM já
# versionado no repo — ver docs/mapa-cravinhos.md). Geofabrik NÃO tem extract
# de SP (só Brasil ~2GB) e ghcr.io/osmium está bloqueado na rede do dev-workstation;
# osrm-extract da imagem oficial (Docker Hub) lê .osm XML direto.
#
# Cobertura: bbox da sede urbana (-47.770,-21.375,-47.690,-21.305). Rotas
# para destinos fora desse box não resolvem — para o município inteiro,
# regenere o XML com o bbox completo (docs/mapa-cravinhos.md) ou use
# --completo (baixa o Brasil, ~2GB, lento).
#
# Uso:
#   bash infra/osrm/build-osrm-data.sh             # cidade (default)
#   bash infra/osrm/build-osrm-data.sh --check     # só valida pré-requisitos
#   bash infra/osrm/build-osrm-data.sh --completo  # Brasil inteiro (~2GB)
#
# Passos: [1/3] fonte (XML do repo OU download Geofabrik com --completo)
#         [2/3] osrm-extract + osrm-contract (CH — algoritmo do compose)
#         [3/3] como subir
#
# Exit codes: 0 ok · 1 pré-requisito ausente · 2 falha de passo
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DATA_DIR="${REPO_ROOT}/infra/osrm/data"
XML_CIDADE="${REPO_ROOT}/docs/artefatos/osm-cidade.xml"
OSRM_IMG="osrm/osrm-backend:v5.25.0"

MODO="${1:-}"

# --- modo read-only (--check): valida sem criar/baixar nada ----------------
if [[ "$MODO" == "--check" ]]; then
  fail=0
  command -v docker >/dev/null || { echo "FALTA: docker"; fail=1; }
  [[ -f "$XML_CIDADE" ]] || { echo "FALTA: $XML_CIDADE"; fail=1; }
  docker image inspect "$OSRM_IMG" >/dev/null 2>&1 \
    || echo "AVISO: imagem $OSRM_IMG não local (docker pull será necessário)"
  [[ $fail -eq 1 ]] && exit 1
  echo "check OK: docker disponível, XML da cidade presente."
  [[ -f "$DATA_DIR/cravinhos.osrm" ]] \
    && echo "grafo já existe: $DATA_DIR/cravinhos.osrm" \
    || echo "grafo ainda não construído"
  exit 0
fi

# --- pré-requisitos ---------------------------------------------------------
command -v docker >/dev/null || { echo "ERRO: docker necessário" >&2; exit 1; }
mkdir -p "$DATA_DIR"

if [[ "$MODO" == "--completo" ]]; then
  echo "PLANO (--completo):"
  echo "  [1/3] download brazil-latest.osm.pbf (Geofabrik, ~2GB)"
  echo "  [2/3] osrm-extract + osrm-contract"
  echo "  [3/3] como subir"
  PBF="$DATA_DIR/brazil-latest.osm.pbf"
  if [[ ! -f "$PBF" ]]; then
    curl -fL --retry 3 -o "$PBF" \
      "https://download.geofabrik.de/south-america/brazil/brazil-latest.osm.pbf" \
      || { echo "ERRO no download Geofabrik" >&2; exit 2; }
  fi
  ENTRADA="$PBF"
else
  echo "PLANO (cidade):"
  echo "  [1/3] fonte: $XML_CIDADE"
  echo "  [2/3] osrm-extract + osrm-contract (CH)"
  echo "  [3/3] como subir"
  [[ -f "$XML_CIDADE" ]] || { echo "ERRO: $XML_CIDADE ausente (ver docs/mapa-cravinhos.md)" >&2; exit 1; }
  cp "$XML_CIDADE" "$DATA_DIR/cravinhos.osm"
  ENTRADA="/data/cravinhos.osm"
fi

echo "[2/3] osrm-extract + osrm-contract…"
docker run --rm -v "$DATA_DIR":/data "$OSRM_IMG" osrm-extract -p /opt/car.lua "$ENTRADA" \
  || { echo "ERRO no osrm-extract" >&2; exit 2; }
docker run --rm -v "$DATA_DIR":/data "$OSRM_IMG" osrm-contract /data/cravinhos.osrm \
  || { echo "ERRO no osrm-contract" >&2; exit 2; }

echo "[3/3] pronto. Suba o roteador (algoritmo CH):"
echo "  docker compose -f infra/docker-compose.yml --profile routing up -d"
echo "  health: curl 'http://localhost:5001/route/v1/driving/-47.7292,-21.3403;-47.7195,-21.3490?overview=false'"
