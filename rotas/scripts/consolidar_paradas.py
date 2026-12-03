#!/usr/bin/env python3
"""Consolidates stops from MULTIPLE runs of a line/direction/variant.

Each raw track has stops detected by ingestar_track; with N runs, the
stops must become a canonical record: clusters across runs by
proximity + frequency of appearance (confidence) + ordering along the
corridor (projection onto spine = longest run's trace).

Usage:
  consolidar_paradas.py tracks/raw/*.gpx --check
  consolidar_paradas.py tracks/raw/2026-*_cravinhos_ida_A*.gpx
  consolidar_paradas.py tracks/raw/*.gpx --linha cravinhos --sentido ida \
      --exportar-onibus ../../onibus/site

Output: tracks/processados/consolidado_<linha>_<sentido>[_via].geojson —
trace (spine) + consolidated stops (props: confianca, corridas,
duracao_media_s). The --exportar-onibus REWRITES geo/<linha>.geojson on the site
with the consolidated version (final product of phase 3).

Exit codes: 0 ok · 2 usage/prerequisite · 3 processing error.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingestar_track import _defaults_do_nome, _detectar_paradas, _limpar, _stats  # noqa: E402
from lib.geo import feature_linha, feature_ponto, fc, haversine, parse_gpx  # noqa: E402

RAIO_CLUSTER_M = 120.0     # stops from different runs <120 m apart = same stop
MIN_CORRIDAS = 1           # appears in ≥1 run (confidence scales with N)


def _corridas(arquivos: list[Path]) -> list[dict]:
    """Parses each GPX → {nome, pontos, paradas, stats}."""
    out = []
    for arq in arquivos:
        pontos = _limpar(parse_gpx(str(arq)))
        paradas = _detectar_paradas(pontos)
        out.append({
            "nome": arq.name,
            "pontos": pontos,
            "paradas": paradas,
            "stats": _stats(pontos),
        })
    return out


def _espinha(corridas: list[dict]) -> list[dict]:
    """The run with the longest distance defines the sorting spine."""
    return max(corridas, key=lambda c: c["stats"]["distancia_km"])["pontos"]


def _dist_ao_longo(espinha: list[dict], lat: float, lon: float) -> float:
    """Accumulated distance (m) along the spine of the point closest to (lat,lon)."""
    alvo = {"lat": lat, "lon": lon}
    melhor_i, melhor_d = 0, float("inf")
    acumulado = 0.0
    melhor_acum = 0.0
    for i, p in enumerate(espinha):
        d = haversine(p, alvo)
        if d < melhor_d:
            melhor_d, melhor_i, melhor_acum = d, i, acumulado
        acumulado += haversine(p, espinha[i + 1]) if i + 1 < len(espinha) else 0.0
    # interpolate up to next point to refine
    if melhor_i + 1 < len(espinha):
        seg = haversine(espinha[melhor_i], espinha[melhor_i + 1])
        if seg > 1:
            frac = max(0.0, min(1.0, 1 - melhor_d / seg))
            melhor_acum += seg * frac
    return melhor_acum


def consolidar(corridas: list[dict]) -> tuple[list[dict], list[dict]]:
    """Clusters stops from all runs (single-linkage within radius)."""
    todas = []  # (corrida_idx, parada)
    for ci, c in enumerate(corridas):
        for p in c["paradas"]:
            todas.append((ci, p))
    clusters: list[list[tuple[int, dict]]] = []
    for item in sorted(todas, key=lambda it: (it[1]["inicio"])):
        colocado = False
        for cl in clusters:
            if any(haversine({"lat": item[1]["lat"], "lon": item[1]["lon"]},
                             {"lat": o[1]["lat"], "lon": o[1]["lon"]}) <= RAIO_CLUSTER_M
                   for o in cl):
                cl.append(item)
                colocado = True
                break
        if not colocado:
            clusters.append([item])

    espinha = _espinha(corridas)
    out = []
    for cl in clusters:
        corridas_distintas = {ci for ci, _ in cl}
        if len(corridas_distintas) < MIN_CORRIDAS:
            continue
        lat = sum(p["lat"] for _, p in cl) / len(cl)
        lon = sum(p["lon"] for _, p in cl) / len(cl)
        out.append({
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "corridas": len(corridas_distintas),
            "confianca": round(len(corridas_distintas) / len(corridas), 2),
            "duracao_media_s": round(sum(p["duracao_s"] for _, p in cl) / len(cl)),
            "ordem_km": round(_dist_ao_longo(espinha, lat, lon) / 1000, 2),
        })
    out.sort(key=lambda p: p["ordem_km"])
    for n, p in enumerate(out, 1):
        p["ordem"] = n
    return out, espinha


def _nome_saida(linha: str, sentido: str, via: str | None) -> str:
    n = f"consolidado_{linha}_{sentido}"
    if via:
        n += f"_{via}"
    return n + ".geojson"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("gpx", nargs="+", help="GPX files of runs for the same line/direction/variant")
    ap.add_argument("--check", action="store_true", help="process and report, nothing written")
    ap.add_argument("--linha", help="default: from 1st file name")
    ap.add_argument("--sentido", choices=["ida", "volta"], help="default: from name")
    ap.add_argument("--via", choices=["A", "B"], help="default: from name")
    ap.add_argument("--exportar-onibus", metavar="SITE_DIR",
                    help="rewrites SITE_DIR/geo/<linha>.geojson with the consolidated data")
    args = ap.parse_args()

    arquivos = [Path(a) for a in args.gpx]
    faltando = [str(a) for a in arquivos if not a.is_file()]
    if faltando:
        print(f"✗ not found: {faltando}")
        return 2

    linha_def, sentido_def, via_def = _defaults_do_nome(arquivos[0])
    linha = args.linha or linha_def
    sentido = args.sentido or sentido_def
    via = args.via or via_def
    if not linha or not sentido:
        print("✗ --linha and --sentido required (or filename following convention)")
        return 2

    print(f"PLAN — consolidating {linha}/{sentido}" + (f"/via {via}" if via else ""))
    print(f"  runs: {len(arquivos)} · cluster ≤ {RAIO_CLUSTER_M:.0f} m · spine = longest trace")

    try:
        corridas = _corridas(arquivos)
        paradas, espinha = consolidar(corridas)
    except Exception as exc:  # GpxError and derivatives — caught, reported, exits 3
        print(f"✗ processing failed: {exc}")
        return 3

    for c in corridas:
        print(f"  {c['nome']}: {len(c['paradas'])} stops · {c['stats']['distancia_km']} km")
    print(f"→ {len(paradas)} consolidated stops:")
    for p in paradas:
        print(f"  #{p['ordem']:02d} km {p['ordem_km']:>5} · {p['corridas']}/{len(corridas)} runs "
              f"(conf. {p['confianca']:.2f}) · ~{p['duracao_media_s']}s")

    if args.check:
        print("✓ --check: nothing written")
        return 0

    features = [feature_ponto(p["lat"], p["lon"],
                              {"tipo": "parada", "consolidado": True,
                               "sentido": sentido, **p})
                for p in paradas]
    if espinha:
        features.insert(0, feature_linha(
            [[round(p["lon"], 6), round(p["lat"], 6)] for p in espinha],
            {"tipo": "tracado", "sentido": sentido, "via": via,
             "rotulo": sentido + (f" · via {via}" if via else ""),
             "fonte": f"consolidated from {len(corridas)} runs"}))

    doc = fc(features, {"linha": linha, "consolidado": True,
                        "corridas": len(corridas),
                        "atualizadoEm": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                        "fontes": [c["nome"] for c in corridas]})

    if args.exportar_onibus:
        site = Path(args.exportar_onibus)
        geo = site / "geo"
        geo.mkdir(parents=True, exist_ok=True)
        destino = geo / f"{linha}.geojson"
        destino.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
        print(f"✓ site updated → {destino} (REWRITTEN with consolidated data)")

    saida_dir = arquivos[0].parents[1] / "processados" if arquivos[0].parent.name == "raw" else arquivos[0].parent
    saida_dir.mkdir(parents=True, exist_ok=True)
    saida = saida_dir / _nome_saida(linha, sentido, via)
    saida.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    print(f"✓ consolidated GeoJSON → {saida}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
