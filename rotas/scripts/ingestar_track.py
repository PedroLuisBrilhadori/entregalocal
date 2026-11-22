#!/usr/bin/env python3
"""Ingesta um track GPX → GeoJSON com traçado, paradas e estatísticas.

O que faz:
  1. parse do GPX (timestamps obrigatórios) e limpeza (pontos redundantes);
  2. estatísticas (distância, duração, tempo em movimento, velocidades);
  3. detecção de paradas: pontos lentos (dwell) OU gap temporal com pouco
     deslocamento (apps com auto-detect não gravam parado);
  4. GeoJSON: LineString tipo=tracado + Points tipo=parada (+ props.stats);
  5. opcional: exporta/funde para o site do onibus (aba Mapa).

Uso:
  ingestar_track.py <track.gpx> --check
  ingestar_track.py <track.gpx>
  ingestar_track.py <track.gpx> --exportar-onibus ../onibus/site --linha cravinhos --sentido ida

Convenção do nome (parseada p/ defaults): AAAA-MM-DD_linha_sentido_via(_obs).gpx
Exit codes: 0 ok · 2 uso/pré-requisito · 3 erro de processamento.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.geo import (GpxError, distancia_total, feature_linha, feature_ponto,  # noqa: E402
                     fc, haversine, parse_gpx, velocidades)

VEL_PARADA_MS = 1.5     # abaixo disso, "parado"
MIN_DWELL_S = 20        # sustain mínimo para contar parada
RAIO_PARADA_M = 60.0    # pontos de parada a menos de 60 m = mesma parada
GAP_PARADA_S = 25.0     # gap temporal com deslocamento curto = parada (auto-detect)
GAP_DESLOC_M = 80.0     # deslocamento máximo aceito no caso gap
FINO_MIN_M = 5.0        # no traçado, remove pontos que andaram < 5 m


def _limpar(pontos: list[dict]) -> list[dict]:
    out = [pontos[0]]
    for p in pontos[1:]:
        if haversine(out[-1], p) < 1.0 and (p["t"] - out[-1]["t"]).total_seconds() <= 1.0:
            continue
        out.append(p)
    return out


def _stats(pontos: list[dict]) -> dict:
    vels = velocidades(pontos)
    dur = (pontos[-1]["t"] - pontos[0]["t"]).total_seconds()
    movendo = sum(1 for v in vels if v > VEL_PARADA_MS)
    dt_medio = dur / max(1, len(vels))
    return {
        "pontos": len(pontos),
        "distancia_km": round(distancia_total(pontos) / 1000, 2),
        "duracao_min": round(dur / 60, 1),
        "movendo_min": round(movendo * dt_medio / 60, 1),
        "vel_media_kmh": round(distancia_total(pontos) / dur * 3.6, 1) if dur else 0.0,
        "vel_max_kmh": round(max(vels) * 3.6, 1) if vels else 0.0,
    }


def _candidatos_parada(pontos: list[dict]) -> list[dict]:
    """Índices candidato a parada pelos dois sinais (dwell e gap)."""
    vels = velocidades(pontos)
    cands: set[int] = set()
    # sinal 1: sequência de pontos lentos
    corrida: list[int] = []
    for i, v in enumerate(vels):
        if v < VEL_PARADA_MS:
            corrida.append(i)
        else:
            if corrida:
                dur = (pontos[corrida[-1] + 1]["t"] - pontos[corrida[0]]["t"]).total_seconds()
                if dur >= MIN_DWELL_S:
                    cands.update(corrida)
                corrida = []
    if corrida:
        dur = (pontos[-1]["t"] - pontos[corrida[0]]["t"]).total_seconds()
        if dur >= MIN_DWELL_S:
            cands.update(corrida)
    # sinal 2: gap temporal com pouco deslocamento
    for i in range(len(pontos) - 1):
        dt = (pontos[i + 1]["t"] - pontos[i]["t"]).total_seconds()
        if dt >= GAP_PARADA_S and haversine(pontos[i], pontos[i + 1]) <= GAP_DESLOC_M:
            cands.add(i)
            cands.add(i + 1)
    return [{"idx": i, **pontos[i]} for i in sorted(cands)]


def _detectar_paradas(pontos: list[dict]) -> list[dict]:
    """Clusteriza candidatos por proximidade (single-linkage, RAIO_PARADA_M)."""
    cands = _candidatos_parada(pontos)
    clusters: list[list[dict]] = []
    for c in cands:
        if clusters and haversine(clusters[-1][-1], c) <= RAIO_PARADA_M:
            clusters[-1].append(c)
        else:
            clusters.append([c])
    paradas = []
    for bloco in clusters:
        dur = (bloco[-1]["t"] - bloco[0]["t"]).total_seconds()
        if dur < MIN_DWELL_S and len(bloco) == 2 and \
                (bloco[1]["t"] - bloco[0]["t"]).total_seconds() < GAP_PARADA_S:
            continue  # falso positivo curto
        lat = sum(p["lat"] for p in bloco) / len(bloco)
        lon = sum(p["lon"] for p in bloco) / len(bloco)
        paradas.append({
            "lat": round(lat, 6), "lon": round(lon, 6),
            "inicio": bloco[0]["t"].astimezone(timezone.utc).isoformat(),
            "duracao_s": round(dur),
            "n_pontos": len(bloco),
        })
    paradas.sort(key=lambda p: p["inicio"])
    for n, p in enumerate(paradas, 1):
        p["ordem"] = n
    return paradas


def _traçado(pontos: list[dict]) -> list[list[float]]:
    """Coordenadas do traçado, afinadas (remove pontos que andaram < FINO_MIN_M)."""
    coords = [[round(pontos[0]["lon"], 6), round(pontos[0]["lat"], 6)]]
    for p in pontos[1:]:
        if haversine({"lat": coords[-1][1], "lon": coords[-1][0]}, p) >= FINO_MIN_M:
            coords.append([round(p["lon"], 6), round(p["lat"], 6)])
    if [round(pontos[-1]["lon"], 6), round(pontos[-1]["lat"], 6)] != coords[-1]:
        coords.append([round(pontos[-1]["lon"], 6), round(pontos[-1]["lat"], 6)])
    return coords


def _defaults_do_nome(arquivo: Path) -> tuple[str | None, str | None, str | None]:
    partes = arquivo.stem.split("_")
    linha = partes[1] if len(partes) > 1 else None
    sentido = None
    via = None
    if len(partes) > 2 and partes[2] in ("ida", "volta"):
        sentido = partes[2]
    if len(partes) > 3 and partes[3] in ("A", "B"):
        via = partes[3]
    return linha, sentido, via


def _funde_export(caminho: Path, linha: str, sentido: str, via: str | None,
                  features: list[dict], stats: dict, fonte: str) -> dict:
    """Lê/funde o geojson da linha no site; substitui features do mesmo sentido."""
    if caminho.exists():
        doc = json.loads(caminho.read_text(encoding="utf-8"))
    else:
        doc = fc([], {"linha": linha, "atualizadoEm": None})
    doc.setdefault("features", [])
    doc["features"] = [f for f in doc["features"]
                       if (f.get("properties") or {}).get("sentido") != sentido]
    rotulo = f"{sentido}" + (f" · via {via}" if via else "")
    doc["features"].append(feature_linha(
        [c for f in features if f["geometry"]["type"] == "LineString" for c in f["geometry"]["coordinates"]],
        {"tipo": "tracado", "sentido": sentido, "via": via, "rotulo": rotulo,
         "fonte": fonte, "stats": stats}))
    doc["features"].extend(f for f in features if f["geometry"]["type"] == "Point")
    doc.setdefault("properties", {})
    doc["properties"]["linha"] = linha
    doc["properties"]["atualizadoEm"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return doc


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("gpx", help="arquivo .gpx (tracks/raw/...)")
    ap.add_argument("--check", action="store_true", help="parse+stats de verdade, nada escrito")
    ap.add_argument("--exportar-onibus", metavar="SITE_DIR",
                    help="exporta/funde p/ SITE_DIR/geo/<linha>.geojson (aba Mapa)")
    ap.add_argument("--linha", help="id da linha no site (default: do nome do arquivo)")
    ap.add_argument("--sentido", choices=["ida", "volta"], help="default: do nome do arquivo")
    ap.add_argument("--via", choices=["A", "B"], help="variante (só Cravinhos)")
    args = ap.parse_args()

    arq = Path(args.gpx)
    if not arq.is_file():
        print(f"✗ não achei {arq}")
        return 2

    linha_def, sentido_def, via_def = _defaults_do_nome(arq)
    linha = args.linha or linha_def
    sentido = args.sentido or sentido_def
    via = args.via or via_def

    try:
        pontos = parse_gpx(str(arq))
        pontos = _limpar(pontos)
        stats = _stats(pontos)
        paradas = _detectar_paradas(pontos)
        coords = _traçado(pontos)
    except GpxError as exc:
        print(f"✗ {arq.name}: {exc}")
        return 3

    print(f"── {arq.name} ──")
    print(f"  pontos: {stats['pontos']} · distância: {stats['distancia_km']} km · "
          f"duração: {stats['duracao_min']} min · em movimento: {stats['movendo_min']} min")
    print(f"  vel média: {stats['vel_media_kmh']} km/h · máx: {stats['vel_max_kmh']} km/h")
    print(f"  paradas detectadas: {len(paradas)}")
    for p in paradas:
        h = p["inicio"][11:16]
        print(f"    #{p['ordem']:02d} {h} UTC · {p['duracao_s']:>3}s · {p['n_pontos']} pts")

    if args.check:
        print("✓ --check: nada escrito")
        return 0

    saida_dir = arq.parents[1] / "processados" if arq.parent.name == "raw" else arq.parent
    saida = saida_dir / f"{arq.stem}.geojson"
    features = [feature_linha(coords, {"tipo": "tracado", "sentido": sentido, "via": via,
                                       "fonte": arq.name})]
    features += [feature_ponto(p["lat"], p["lon"],
                               {"tipo": "parada", "sentido": sentido, **p})
                 for p in paradas]
    doc = fc(features, {"fonte": arq.name, "gerado_em": datetime.now(timezone.utc).isoformat(),
                        "stats": stats})

    if args.exportar_onibus:
        if not linha or not sentido:
            print("✗ exportação exige --linha e --sentido (ou nome do arquivo na convenção)")
            return 2
        site = Path(args.exportar_onibus)
        geo_dir = site / "geo"
        geo_dir.mkdir(parents=True, exist_ok=True)
        destino = geo_dir / f"{linha}.geojson"
        doc_site = _funde_export(destino, linha, sentido, via, features, stats, arq.name)
        destino.write_text(json.dumps(doc_site, ensure_ascii=False), encoding="utf-8")
        print(f"✓ exportado → {destino} (sentido '{sentido}' substituído, paradas adicionadas)")

    saida_dir.mkdir(parents=True, exist_ok=True)
    saida.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    print(f"✓ GeoJSON → {saida}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
