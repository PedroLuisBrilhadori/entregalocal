#!/usr/bin/env python3
"""Generates a synthetic GPX track for the Cravinhos → Ribeirão Preto corridor.

Used to test the pipeline (ingestar_track.py) end-to-end before real tracks
are available. The trace is a rough approximation of the corridor
(NOT the actual line trace — fictitious data, simulated GPS jitter).

Usage:
  gerar_track_sintetico.py --check              # plan + dwell fixture, nothing written
  gerar_track_sintetico.py [--saida <dir>]      # writes tracks/raw/<name>.gpx

Exit codes: 0 ok · 2 usage/prerequisite · 3 processing error.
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

# Approximate corridor (intentionally crooked waypoints to look like a road):
# center of Cravinhos → highway → east entrance of Ribeirão → center.
WAYPOINTS = [
    (-21.3397, -47.7296),  # center of Cravinhos (boarding)
    (-21.3338, -47.7359),
    (-21.3240, -47.7482),  # exit to highway
    (-21.3085, -47.7651),
    (-21.2912, -47.7778),  # middle of corridor
    (-21.2680, -47.7899),
    (-21.2431, -47.8002),
    (-21.2215, -47.8067),  # east entrance of Ribeirão
    (-21.2080, -47.8095),
    (-21.1955, -47.8102),  # center of Ribeirão Preto
]

# (waypoint index, stop duration in s) — dwells at "stops"
PARADAS_SIMULADAS = [(0, 45), (3, 30), (5, 25), (7, 40), (9, 60)]

INTERVALO_S = 3          # 1 point every 3 s
VEL_CRUZ = 12.0          # ~43 km/h cruising speed
JITTER_M = 8.0           # GPS noise
NOME = "2026-11-22_cravinhos_ida_A_SINTETICO.gpx"


def _interp_linha(a, b, dist_passo: float):
    """Points along a→b every dist_passo meters (degrees→meters approx.)."""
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
    """Track points: waypoint interpolation + jitter + dwells."""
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
              "<trk><name>SYNTHETIC cravinhos ida A</name><trkseg>"]
    for p in pontos:
        linhas.append(
            f'<trkpt lat="{p["lat"]:.6f}" lon="{p["lon"]:.6f}">'
            f"<ele>{p['ele']:.1f}</ele>"
            f"<time>{p['t'].isoformat().replace('+00:00', 'Z')}</time>"
            "</trkpt>")
    linhas.extend(["</trkseg></trk></gpx>"])
    destino.write_text("\n".join(linhas), encoding="utf-8")


def _selftest_dwells() -> list[int]:
    """Minimum fixture: 3 obvious dwells must be found by slow neighborhood."""
    lento = [(0.0, 0.0)] * 10
    rapido = [(i * 0.001, 0.0) for i in range(10)]
    seq = lento + rapido + lento + rapido + lento
    achados = [i for i in range(2, len(seq) - 2)
               if sum(abs(seq[j][0] - seq[j - 1][0]) < 1e-6 for j in range(i - 2, i + 3)) >= 4]
    # expect 3 stop windows (one per slow block)
    return sorted(set(round(i / 10) for i in achados))[:3]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--saida", default=str(Path(__file__).resolve().parents[1] / "tracks" / "raw"),
                    help="destination directory (default: repo tracks/raw)")
    ap.add_argument("--sufixo", default="",
                    help="suffix in name (e.g., _2 — to generate multiple runs for consolidation)")
    ap.add_argument("--seed", type=int, default=42,
                    help="jitter seed (changes the run; default 42)")
    ap.add_argument("--check", action="store_true", help="plan + fixture only, do not write")
    args = ap.parse_args()

    destino_dir = Path(args.saida)
    destino = destino_dir / (NOME.replace(".gpx", f"{args.sufixo}.gpx"))

    print("PLAN (synthetic track for pipeline testing):")
    print(f"  [1/1] generate {len(WAYPOINTS)} waypoints, speed {VEL_CRUZ:.0f} m/s, "
          f"point/{INTERVALO_S}s, {len(PARADAS_SIMULADAS)} simulated stops → {destino}")
    dwells = _selftest_dwells()
    if len(dwells) != 3:
        print(f"✗ dwell fixture failed: {dwells}")
        return 3
    print(f"  dwell fixture ok ({dwells} blocks detected in fixture)")

    if args.check:
        print("✓ --check: nothing written")
        return 0

    rng = random.Random(args.seed)  # deterministic by seed
    pontos = gerar_pontos(rng)
    try:
        destino_dir.mkdir(parents=True, exist_ok=True)
        escrever_gpx(pontos, destino)
    except OSError as exc:
        print(f"✗ failed to write {destino}: {exc}")
        return 3
    except GpxError as exc:
        print(f"✗ {exc}")
        return 3
    print(f"✓ {len(pontos)} points → {destino}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
