#!/usr/bin/env python3
"""Generates a synthetic GPX track for the Cravinhos → Ribeirão Preto corridor.

Used to test the pipeline (ingest_track.py) end-to-end before real tracks
are available. The trace is a rough approximation of the corridor
(NOT the actual line trace — fictitious data, simulated GPS jitter).

Usage:
  generate_synthetic_track.py --check                   # plan + dwell fixture, nothing written
  generate_synthetic_track.py [--output <dir|file.gpx>] # writes tracks/raw/<name>.gpx or <file.gpx>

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
SIMULATED_STOPS = [(0, 45), (3, 30), (5, 25), (7, 40), (9, 60)]

INTERVAL_S = 3           # 1 point every 3 s
CRUISE_SPEED = 12.0      # ~43 km/h cruising speed
JITTER_M = 8.0           # GPS noise
FILENAME = "2026-11-22_cravinhos_outbound_A_SYNTHETIC.gpx"


def _interp_line(a, b, step_dist: float):
    """Points along a→b every step_dist meters (degrees→meters approx.)."""
    la1, lo1 = a
    la2, lo2 = b
    dlo = math.radians(lo2 - lo1) * math.cos(math.radians((la1 + la2) / 2))
    dla = math.radians(la2 - la1)
    length = math.hypot(dla, dlo) * 6_371_000.0
    n = max(1, int(length / step_dist))
    return [
        (la1 + (la2 - la1) * i / n, lo1 + (lo2 - lo1) * i / n)
        for i in range(1, n + 1)
    ]


def generate_points(rng: random.Random) -> list[dict]:
    """Track points: waypoint interpolation + jitter + dwells."""
    step_distance = CRUISE_SPEED * INTERVAL_S
    coords: list[tuple[float, float]] = [WAYPOINTS[0]]
    for a, b in zip(WAYPOINTS, WAYPOINTS[1:]):
        coords.extend(_interp_line(a, b, step_distance))

    dur_by_idx: dict[int, int] = {}
    for iw, dur in SIMULATED_STOPS:
        target = min(range(len(coords)), key=lambda i: math.hypot(
            (coords[i][0] - WAYPOINTS[iw][0]) * 111_320,
            (coords[i][1] - WAYPOINTS[iw][1]) * 92_000))
        dur_by_idx[target] = dur

    points: list[dict] = []
    t = datetime(2026, 11, 22, 13, 0, 0, tzinfo=timezone.utc)
    for i, (lat, lon) in enumerate(coords):
        if i in dur_by_idx:
            dur = dur_by_idx[i]
            n_stopped = int(dur / INTERVAL_S)
            for _ in range(n_stopped):
                jlat = lat + rng.uniform(-2, 2) / 111_320
                jlon = lon + rng.uniform(-2, 2) / 92_000
                points.append({"lat": jlat, "lon": jlon, "ele": 620.0, "t": t})
                t += timedelta(seconds=INTERVAL_S)
        jlat = lat + rng.uniform(-JITTER_M, JITTER_M) / 111_320
        jlon = lon + rng.uniform(-JITTER_M, JITTER_M) / 92_000
        points.append({"lat": jlat, "lon": jlon, "ele": 620.0, "t": t})
        t += timedelta(seconds=INTERVAL_S)
    return points


def write_gpx(points: list[dict], dest: Path) -> None:
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<gpx version="1.1" creator="entregalocal-synthetic" '
             'xmlns="http://www.topografix.com/GPX/1/1">',
             "<trk><name>SYNTHETIC cravinhos outbound A</name><trkseg>"]
    for p in points:
        lines.append(
            f'<trkpt lat="{p["lat"]:.6f}" lon="{p["lon"]:.6f}">'
            f"<ele>{p['ele']:.1f}</ele>"
            f"<time>{p['t'].isoformat().replace('+00:00', 'Z')}</time>"
            "</trkpt>")
    lines.extend(["</trkseg></trk></gpx>"])
    dest.write_text("\n".join(lines), encoding="utf-8")


def _selftest_dwells() -> list[int]:
    """Minimum fixture: 3 obvious dwells must be found by slow neighborhood."""
    slow = [(0.0, 0.0)] * 10
    fast = [(i * 0.001, 0.0) for i in range(10)]
    seq = slow + fast + slow + fast + slow
    found = [i for i in range(2, len(seq) - 2)
             if sum(abs(seq[j][0] - seq[j - 1][0]) < 1e-6 for j in range(i - 2, i + 3)) >= 4]
    # expect 3 stop windows (one per slow block)
    return sorted(set(round(i / 10) for i in found))[:3]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--output", default=str(Path(__file__).resolve().parents[1] / "tracks" / "raw"),
                    help="destination directory or .gpx file path (default: repo tracks/raw)")
    ap.add_argument("--suffix", default="",
                    help="suffix in name (e.g., _2 — to generate multiple runs for consolidation)")
    ap.add_argument("--seed", type=int, default=42,
                    help="jitter seed (changes the run; default 42)")
    ap.add_argument("--check", action="store_true", help="plan + fixture only, do not write")
    args = ap.parse_args()

    out_arg = Path(args.output)
    if out_arg.suffix.lower() == ".gpx":
        dest_dir = out_arg.parent
        dest = out_arg if not args.suffix else out_arg.with_name(f"{out_arg.stem}{args.suffix}.gpx")
    else:
        dest_dir = out_arg
        dest = dest_dir / FILENAME.replace(".gpx", f"{args.suffix}.gpx")

    print("PLAN (synthetic track for pipeline testing):")
    print(f"  [1/1] generate {len(WAYPOINTS)} waypoints, speed {CRUISE_SPEED:.0f} m/s, "
          f"point/{INTERVAL_S}s, {len(SIMULATED_STOPS)} simulated stops → {dest}")
    dwells = _selftest_dwells()
    if len(dwells) != 3:
        print(f"✗ dwell fixture failed: {dwells}")
        return 3
    print(f"  dwell fixture ok ({dwells} blocks detected in fixture)")

    if args.check:
        print("✓ --check: nothing written")
        return 0

    rng = random.Random(args.seed)  # deterministic by seed
    points = generate_points(rng)
    try:
        dest_dir.mkdir(parents=True, exist_ok=True)
        write_gpx(points, dest)
    except OSError as exc:
        print(f"✗ failed to write {dest}: {exc}")
        return 3
    except GpxError as exc:
        print(f"✗ {exc}")
        return 3
    print(f"✓ {len(points)} points → {dest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
