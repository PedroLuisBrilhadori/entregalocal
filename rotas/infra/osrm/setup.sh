#!/usr/bin/env bash
# setup.sh — prepara o extract OSM da região e o dado do OSRM (map-matching).
#
# ⚠ STATUS 2026-11-22: BLOQUEADO por fonte de dados (nenhuma das 3 funciona
# nesta rede agora):
#   1. Geofabrik: 404 até p/ arquivos listados no índice (só `brazil-latest`,
#      ~2 GB, e mesmo ele 404 — aparente problema deles no dia);
#   2. API 0.6 /map: limite de 50k NÓS por chamada — a metade oeste do
#      corredor (Ribeirão Preto urbana) estoura com folga;
#   3. Overpass + mirrors (.ch, osm.fr): bloqueados/vazios nesta rede
#      (mesmo comportamento da sessão "APIs de mapa públicas sem custo").
# CAMINHOS P/ DESBLOQUEAR (qualquer um serve, depois rode este script):
#   - aguardar a Geofabrik se normalizar e rodar com URL=brazil-latest
#     (~2 GB, o osmium recorta o corredor);
#   - extract custom interativo em https://extract.bbbike.org (polígono do
#     corredor → .osm.pbf por e-mail/link, minutos) → salvar como
#     data/regiao.osm.pbf e pular direto p/ o passo [3/4].
# O map-matching é REFINAMENTO (fase 2.5) — o traçado cru do GPX já renderiza
# no mapa do site sem isso.
#
# Uso:
#   setup.sh --check    # pré-requisitos + plano, NADA baixa
#   setup.sh            # executa tudo (idempotente por presença dos arquivos)
#
# Exit codes: 0 ok · 2 pré-requisito ausente · 3 falha de execução.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA="$DIR/data"
BBOX="-47.90,-21.80,-47.30,-21.05"   # oeste,sul,leste,norte (Ribeirão⇄Jardinópolis)

CHECK=0
[ "${1:-}" = "--check" ] && CHECK=1

echo "PLANO (OSRM data p/ map-matching — corredor Ribeirão/Cravinhos/Jardinópolis):"
echo "  [1/4] baixar 2 metades do corredor pela API 0.6 do OSM (Geofabrik 404 no dia)"
echo "  [2/4] osmium merge → regiao.osm.pbf (bbox $BBOX)"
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
  [ -f "$DATA/regiao.osm.pbf" ] && echo "  (regiao.osm.pbf já existe — download/merge pulados)"
  exit 0
fi

mkdir -p "$DATA"

# Fonte: API 0.6 direta do OSM (Geofabrik estava 404 no dia 2026-11-22, mesmo
# p/ arquivos listados no índice; Overpass bloqueado nesta rede — ver sessão
# "APIs de mapa públicas sem custo"). O limite da rota /map é 0.25°² por
# chamada: o corredor (0.45°²) vai em DUAS metades SEM sobreposição; objetos
# que cruzam a emenda vêm nas duas (a API devolve ways inteiros) e o
# `osmium merge` colapsa as cópias idênticas.
METADE_OESTE="bbox=-47.90,-21.80,-47.60,-21.05"   # 0.30°×0.75° = 0.225°² ✓
METADE_LESTE="bbox=-47.60,-21.80,-47.30,-21.05"   # idem ✓

if [ ! -f "$DATA/regiao.osm.pbf" ]; then
  echo "[1/4] baixando 2 metades do corredor pela API 0.6 (pode levar minutos)…"
  curl -fsSL --retry 3 --max-time 900 -A "rotaslocal-poc/0.1" \
    -o "$DATA/oeste.osm.xml" "https://api.openstreetmap.org/api/0.6/map?$METADE_OESTE"
  curl -fsSL --retry 3 --max-time 900 -A "rotaslocal-poc/0.1" \
    -o "$DATA/leste.osm.xml" "https://api.openstreetmap.org/api/0.6/map?$METADE_LESTE"
else
  echo "[1/4] regiao.osm.pbf já existe — pulando download"
fi

echo "[2/4] merge das metades → regiao.osm.pbf (osmium colapsa duplicados da emenda)…"
if [ ! -f "$DATA/regiao.osm.pbf" ]; then
  docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
    osmium merge --overwrite /data/oeste.osm.xml /data/leste.osm.xml -o /data/regiao.osm.pbf
  echo "  (xmls das metades ficam em $DATA — pode apagar p/ economizar disco)"
else
  echo "  regiao.osm.pbf já existe — pulando"
fi

echo "[3/4] preparando OSRM (car)…"
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-extract -p /opt/car.lua /data/regiao.osm.pbf
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-partition /data/regiao.osrm
docker run --rm -v "$DATA":/data ghcr.io/project-osrm/osrm-backend \
  osrm-customize /data/regiao.osrm

echo "[4/4] pronto. Suba com: docker compose -f $(realpath "$DIR/compose.yaml") up -d"
echo "  match de teste: curl 'http://127.0.0.1:6050/match/v1/driving/-47.73,-21.34;-47.81,-21.18?overview=false'"
