#!/usr/bin/env python3
"""Consolidates stops from MULTIPLE runs of a line/direction/variant.

Each raw track has stops detected by ingest_track; with N runs, the
stops must become a canonical record: clusters across runs by
proximity + frequency of appearance (confidence) + ordering along the
corridor (projection onto spine = longest run's trace).

Usage:
  consolidate_stops.py tracks/raw/*.gpx --check
  consolidate_stops.py tracks/raw/2026-*_cravinhos_outbound_A*.gpx
  consolidate_stops.py tracks/raw/*.gpx --line cravinhos --direction outbound \
      --export-bus ../../onibus/site

Output: tracks/processed/consolidated_<line>_<direction>[_via].geojson —
trace (spine) + consolidated stops (props: confidence, runs,
avg_duration_s). The --export-bus REWRITES geo/<line>.geojson on the site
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
from ingest_track import _clean, _defaults_from_name, _detect_stops, _stats  # noqa: E402
from lib.geo import fc, haversine, line_feature, parse_gpx, point_feature  # noqa: E402

CLUSTER_RADIUS_M = 120.0     # stops from different runs <120 m apart = same stop
MIN_RUNS = 1                 # appears in ≥1 run (confidence scales with N)


def _runs(files: list[Path]) -> list[dict]:
    """Parses each GPX → {name, points, stops, stats}."""
    out = []
    for f in files:
        points = _clean(parse_gpx(str(f)))
        stops = _detect_stops(points)
        out.append({
            "name": f.name,
            "points": points,
            "stops": stops,
            "stats": _stats(points),
        })
    return out


def _spine(runs: list[dict]) -> list[dict]:
    """The run with the longest distance defines the sorting spine."""
    return max(runs, key=lambda r: r["stats"]["distance_km"])["points"]


def _dist_along(spine: list[dict], lat: float, lon: float) -> float:
    """Accumulated distance (m) along the spine of the point closest to (lat,lon)."""
    target = {"lat": lat, "lon": lon}
    best_i, best_d = 0, float("inf")
    accumulated = 0.0
    best_accum = 0.0
    for i, p in enumerate(spine):
        d = haversine(p, target)
        if d < best_d:
            best_d, best_i, best_accum = d, i, accumulated
        accumulated += haversine(p, spine[i + 1]) if i + 1 < len(spine) else 0.0
    # interpolate up to next point to refine
    if best_i + 1 < len(spine):
        seg = haversine(spine[best_i], spine[best_i + 1])
        if seg > 1:
            frac = max(0.0, min(1.0, 1 - best_d / seg))
            best_accum += seg * frac
    return best_accum


def consolidate(runs: list[dict]) -> tuple[list[dict], list[dict]]:
    """Clusters stops from all runs (single-linkage within radius)."""
    all_stops = []  # (run_idx, stop)
    for ri, r in enumerate(runs):
        for p in r["stops"]:
            all_stops.append((ri, p))
    clusters: list[list[tuple[int, dict]]] = []
    for item in sorted(all_stops, key=lambda it: (it[1]["started_at"])):
        placed = False
        for cl in clusters:
            if any(haversine({"lat": item[1]["lat"], "lon": item[1]["lon"]},
                             {"lat": o[1]["lat"], "lon": o[1]["lon"]}) <= CLUSTER_RADIUS_M
                   for o in cl):
                cl.append(item)
                placed = True
                break
        if not placed:
            clusters.append([item])

    spine = _spine(runs)
    out = []
    for cl in clusters:
        distinct_runs = {ri for ri, _ in cl}
        if len(distinct_runs) < MIN_RUNS:
            continue
        lat = sum(p["lat"] for _, p in cl) / len(cl)
        lon = sum(p["lon"] for _, p in cl) / len(cl)
        out.append({
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "runs": len(distinct_runs),
            "confidence": round(len(distinct_runs) / len(runs), 2),
            "avg_duration_s": round(sum(p["duration_s"] for _, p in cl) / len(cl)),
            "order_km": round(_dist_along(spine, lat, lon) / 1000, 2),
        })
    out.sort(key=lambda p: p["order_km"])
    for n, p in enumerate(out, 1):
        p["sequence"] = n
    return out, spine


def _output_name(line: str, direction: str, via: str | None) -> str:
    name = f"consolidated_{line}_{direction}"
    if via:
        name += f"_{via}"
    return name + ".geojson"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("gpx", nargs="+", help="GPX files of runs for the same line/direction/variant")
    ap.add_argument("--check", action="store_true", help="process and report, nothing written")
    ap.add_argument("--line", help="default: from 1st file name")
    ap.add_argument("--direction", choices=["outbound", "inbound"], help="default: from name")
    ap.add_argument("--via", choices=["A", "B"], help="default: from name")
    ap.add_argument("--export-bus", metavar="SITE_DIR",
                    help="rewrites SITE_DIR/geo/<line>.geojson with the consolidated data")
    args = ap.parse_args()

    files = [Path(a) for a in args.gpx]
    missing = [str(a) for a in files if not a.is_file()]
    if missing:
        print(f"✗ not found: {missing}")
        return 2

    line_def, direction_def, via_def = _defaults_from_name(files[0])
    line = args.line or line_def
    direction = args.direction or direction_def
    via = args.via or via_def
    if not line or not direction:
        print("✗ --line and --direction required (or filename following convention)")
        return 2

    print(f"PLAN — consolidating {line}/{direction}" + (f"/via {via}" if via else ""))
    print(f"  runs: {len(files)} · cluster ≤ {CLUSTER_RADIUS_M:.0f} m · spine = longest trace")

    try:
        runs = _runs(files)
        stops, spine = consolidate(runs)
    except Exception as exc:  # GpxError and derivatives — caught, reported, exits 3
        print(f"✗ processing failed: {exc}")
        return 3

    for r in runs:
        print(f"  {r['name']}: {len(r['stops'])} stops · {r['stats']['distance_km']} km")
    print(f"→ {len(stops)} consolidated stops:")
    for p in stops:
        print(f"  #{p['sequence']:02d} km {p['order_km']:>5} · {p['runs']}/{len(runs)} runs "
              f"(conf. {p['confidence']:.2f}) · ~{p['avg_duration_s']}s")

    if args.check:
        print("✓ --check: nothing written")
        return 0

    features = [point_feature(p["lat"], p["lon"],
                              {"type": "stop", "consolidated": True,
                               "direction": direction, **p})
                for p in stops]
    if spine:
        features.insert(0, line_feature(
            [[round(p["lon"], 6), round(p["lat"], 6)] for p in spine],
            {"type": "trace", "direction": direction, "via": via,
             "label": direction + (f" · via {via}" if via else ""),
             "source": f"consolidated from {len(runs)} runs"}))

    doc = fc(features, {"line": line, "consolidated": True,
                        "runs": len(runs),
                        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                        "sources": [r["name"] for r in runs]})

    if args.export_bus:
        site = Path(args.export_bus)
        geo = site / "geo"
        geo.mkdir(parents=True, exist_ok=True)
        dest = geo / f"{line}.geojson"
        dest.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
        print(f"✓ site updated → {dest} (REWRITTEN with consolidated data)")

    out_dir = files[0].parents[1] / "processed" if files[0].parent.name == "raw" else files[0].parent
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / _output_name(line, direction, via)
    out_file.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    print(f"✓ consolidated GeoJSON → {out_file}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
