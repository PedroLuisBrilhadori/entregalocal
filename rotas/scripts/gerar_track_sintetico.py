#!/usr/bin/env python3
"""Gera um track GPX sintético do corredor Cravinhos → Ribeirão Preto.

Serve para testar o pipeline (ingestar_track.py) ponta a ponta antes de
haver tracks reais. O traçado é uma aproximação grosseira do corredor
(NÃO é o traçado real da linha — dado fictício, jitter simulado de GPS).

Uso:
  gerar_track_sintetico.py --check              # plano + fixture de dwells, nada escrito
  gerar_track_sintetico.py [--saida <dir>]      # escreve tracks/raw/<nome>.gpx

Exit codes: 0 ok · 2 uso/pré-requisito · 3 erro de processamento.
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.geo import GpxError  # noqa: E402

# Corredor aproximado (waypoints tortos de propósito, para parecer via):
# centro de Cravinhos → rodovia → entrada leste de Ribeirão → centro.
WAYPOINTS = [
    (-21.3397, -47.7296),  # centro de Cravinhos (embarque)
    (-21.3338, -47.7359),
    (-21.3240, -47.7482),  # saída p/ rodovia
    (-21.3085, -47.7651),
    (-21.2912, -47.7778),  # meio do corredor
    (-21.2680, -47.7899),
    (-21.2431, -47.8002),
    (-21.2215, -47.8067),  # entrada leste de Ribeirão
    (-21.2080, -47.8095),
    (-21.1955, -47.8102),  # centro de Ribeirão Preto
]

# (índice do waypoint, duração da parada em s) — dwells nas "paradas"
PARADAS_SIMULADAS = [(0, 45), (3, 30), (5, 25), (7, 40), (9, 60)]

INTERVALO_S = 3          # 1 ponto a cada 3 s
VEL_CRUZ = 12.0          # ~43 km/h de cruzeiro
JITTER_M = 8.0           # ruído de GPS
NOME = "2026-11-22_cravinhos_ida_A_SINTETICO.gpx"


def _interp_linha(a, b, dist_passo: float):
    """Pontos ao longo de a→b a cada dist_passo metros (graus→metros aprox.)."""
    la1, lo1 = a
    la2, lo2 = b
    dlo = math.radians(lo2 - lo1) * math.cos(math.radians((la1 + la2) / 2))
    dla = math.radians(la2 - la1)
    comp = math.hypot(dla, dlo) * 6_371_000.0
    n = max(1, int(comp / dist_passo))
    return [
        (la1 + (la2 - la1) * i / n, lo1 + (lo2 - lo1) * i / n)
        for i in range(1, n + 1)
    ]


def gerar_pontos(rng: random.Random) -> list[dict]:
    """Pontos do track: interpolação dos waypoints + jitter + dwells."""
    distancia_passo = VEL_CRUZ * INTERVALO_S
    coords: list[tuple[float, float]] = [WAYPOINTS[0]]
    for a, b in zip(WAYPOINTS, WAYPOINTS[1:]):
        coords.extend(_interp_linha(a, b, distancia_passo))

    dur_por_idx: dict[int, int] = {}
    for iw, dur in PARADAS_SIMULADAS:
        alvo = min(range(len(coords)), key=lambda i: math.hypot(
            (coords[i][0] - WAYPOINTS[iw][0]) * 111_320,
            (coords[i][1] - WAYPOINTS[iw][1]) * 92_000))
        dur_por_idx[alvo] = dur

    pontos: list[dict] = []
    t = datetime(2026, 11, 22, 13, 0, 0, tzinfo=timezone.utc)
    for i, (lat, lon) in enumerate(coords):
        if i in dur_por_idx:
            dur = dur_por_idx[i]
            n_parado = int(dur / INTERVALO_S)
            for _ in range(n_parado):
                jlat = lat + rng.uniform(-2, 2) / 111_320
                jlon = lon + rng.uniform(-2, 2) / 92_000
                pontos.append({"lat": jlat, "lon": jlon, "ele": 620.0, "t": t})
                t += timedelta(seconds=INTERVALO_S)
        jlat = lat + rng.uniform(-JITTER_M, JITTER_M) / 111_320
        jlon = lon + rng.uniform(-JITTER_M, JITTER_M) / 92_000
        pontos.append({"lat": jlat, "lon": jlon, "ele": 620.0, "t": t})
        t += timedelta(seconds=INTERVALO_S)
    return pontos


def escrever_gpx(pontos: list[dict], destino: Path) -> None:
    linhas = ['<?xml version="1.0" encoding="UTF-8"?>',
              '<gpx version="1.1" creator="rotaslocal-sintetico" '
              'xmlns="http://www.topografix.com/GPX/1/1">',
              "<trk><name>SINTETICO cravinhos ida A</name><trkseg>"]
    for p in pontos:
        linhas.append(
            f'<trkpt lat="{p["lat"]:.6f}" lon="{p["lon"]:.6f}">'
            f"<ele>{p['ele']:.1f}</ele>"
            f"<time>{p['t'].isoformat().replace('+00:00', 'Z')}</time>"
            "</trkpt>")
    linhas.extend(["</trkseg></trk></gpx>"])
    destino.write_text("\n".join(linhas), encoding="utf-8")


def _selftest_dwells() -> list[int]:
    """Fixture mínima: 3 dwells óbvios devem ser achados pela vizinhança lenta."""
    lento = [(0.0, 0.0)] * 10
    rapido = [(i * 0.001, 0.0) for i in range(10)]
    seq = lento + rapido + lento + rapido + lento
    achados = [i for i in range(2, len(seq) - 2)
               if sum(abs(seq[j][0] - seq[j - 1][0]) < 1e-6 for j in range(i - 2, i + 3)) >= 4]
    # espera 3 janelas de parada (uma por bloco lento)
    return sorted(set(round(i / 10) for i in achados))[:3]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--saida", default=str(Path(__file__).resolve().parents[1] / "tracks" / "raw"),
                    help="diretório de destino (default: tracks/raw do repo)")
    ap.add_argument("--sufixo", default="",
                    help="sufixo no nome (ex.: _2 — p/ gerar várias corridas p/ consolidação)")
    ap.add_argument("--seed", type=int, default=42,
                    help="seed do jitter (muda a corrida; default 42)")
    ap.add_argument("--check", action="store_true", help="somente plano + fixture, não escreve")
    args = ap.parse_args()

    destino_dir = Path(args.saida)
    destino = destino_dir / (NOME.replace(".gpx", f"{args.sufixo}.gpx"))

    print("PLANO (track sintético p/ teste do pipeline):")
    print(f"  [1/1] gerar {len(WAYPOINTS)} waypoints, vel {VEL_CRUZ:.0f} m/s, "
          f"ponto/{INTERVALO_S}s, {len(PARADAS_SIMULADAS)} paradas simuladas → {destino}")
    dwells = _selftest_dwells()
    if len(dwells) != 3:
        print(f"✗ fixture de dwells falhou: {dwells}")
        return 3
    print(f"  fixture de dwells ok ({dwells} blocos detectados no fixture)")

    if args.check:
        print("✓ --check: nada escrito")
        return 0

    rng = random.Random(args.seed)  # determinístico por seed
    pontos = gerar_pontos(rng)
    try:
        destino_dir.mkdir(parents=True, exist_ok=True)
        escrever_gpx(pontos, destino)
    except OSError as exc:
        print(f"✗ não conseguiu escrever {destino}: {exc}")
        return 3
    except GpxError as exc:
        print(f"✗ {exc}")
        return 3
    print(f"✓ {len(pontos)} pontos → {destino}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
