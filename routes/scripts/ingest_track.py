#!/usr/bin/env python3
"""Ingests a GPX track → GeoJSON with trace, stops, and statistics.

What it does:
  1. GPX parse (mandatory timestamps) and cleaning (redundant points);
  2. statistics (distance, duration, moving time, speeds);
  3. stop detection: slow points (dwell) OR time gap with little
     displacement (apps with auto-detect do not record while stopped);
  4. GeoJSON: LineString type=trace + Points type=stop (+ props.stats);
  5. optional: exports/merges into the bus site (Map tab).

Usage:
  ingest_track.py <track.gpx> --check
  ingest_track.py <track.gpx>
  ingest_track.py <track.gpx> --export-bus ../onibus/site --line cravinhos --direction outbound

Filename convention (parsed for defaults): YYYY-MM-DD_line_direction_variant(_obs).gpx
Exit codes: 0 ok · 2 usage/prerequisite · 3 processing error.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.geo import (GpxError, fc, haversine, line_feature,  # noqa: E402
                     parse_gpx, point_feature, speeds, total_distance)

STOP_SPEED_MS = 1.5     # below this, "stopped"
MIN_DWELL_S = 20        # minimum sustain to count as stop
STOP_RADIUS_M = 60.0    # stop points less than 60 m apart = same stop
GAP_STOP_S = 25.0       # time gap with short displacement = stop (auto-detect)
GAP_DISP_M = 80.0       # max displacement accepted for gap case
THIN_MIN_M = 5.0        # in trace, removes points moved < 5 m


def _clean(points: list[dict]) -> list[dict]:
    out = [points[0]]
    for p in points[1:]:
        if haversine(out[-1], p) < 1.0 and (p["t"] - out[-1]["t"]).total_seconds() <= 1.0:
            continue
        out.append(p)
    return out


def _stats(points: list[dict]) -> dict:
    vels = speeds(points)
    dur = (points[-1]["t"] - points[0]["t"]).total_seconds()
    moving = sum(1 for v in vels if v > STOP_SPEED_MS)
    avg_dt = dur / max(1, len(vels))
    return {
        "points": len(points),
        "distance_km": round(total_distance(points) / 1000, 2),
        "duration_min": round(dur / 60, 1),
        "moving_min": round(moving * avg_dt / 60, 1),
        "avg_speed_kmh": round(total_distance(points) / dur * 3.6, 1) if dur else 0.0,
        "max_speed_kmh": round(max(vels) * 3.6, 1) if vels else 0.0,
    }


def _stop_candidates(points: list[dict]) -> list[dict]:
    """Stop candidate indices via both signals (dwell and gap)."""
    vels = speeds(points)
    cands: set[int] = set()
    # signal 1: sequence of slow points
    streak: list[int] = []
    for i, v in enumerate(vels):
        if v < STOP_SPEED_MS:
            streak.append(i)
        else:
            if streak:
                dur = (points[streak[-1] + 1]["t"] - points[streak[0]]["t"]).total_seconds()
                if dur >= MIN_DWELL_S:
                    cands.update(streak)
                streak = []
    if streak:
        dur = (points[-1]["t"] - points[streak[0]]["t"]).total_seconds()
        if dur >= MIN_DWELL_S:
            cands.update(streak)
    # signal 2: time gap with little displacement
    for i in range(len(points) - 1):
        dt = (points[i + 1]["t"] - points[i]["t"]).total_seconds()
        if dt >= GAP_STOP_S and haversine(points[i], points[i + 1]) <= GAP_DISP_M:
            cands.add(i)
            cands.add(i + 1)
    return [{"idx": i, **points[i]} for i in sorted(cands)]


def _detect_stops(points: list[dict]) -> list[dict]:
    """Clusters candidates by proximity (single-linkage, STOP_RADIUS_M)."""
    cands = _stop_candidates(points)
    clusters: list[list[dict]] = []
    for c in cands:
        if clusters and haversine(clusters[-1][-1], c) <= STOP_RADIUS_M:
            clusters[-1].append(c)
        else:
            clusters.append([c])
    stops = []
    for cluster in clusters:
        dur = (cluster[-1]["t"] - cluster[0]["t"]).total_seconds()
        if dur < MIN_DWELL_S and len(cluster) == 2 and \
                (cluster[1]["t"] - cluster[0]["t"]).total_seconds() < GAP_STOP_S:
            continue  # short false positive
        lat = sum(p["lat"] for p in cluster) / len(cluster)
        lon = sum(p["lon"] for p in cluster) / len(cluster)
        stops.append({
            "lat": round(lat, 6), "lon": round(lon, 6),
            "started_at": cluster[0]["t"].astimezone(timezone.utc).isoformat(),
            "duration_s": round(dur),
            "point_count": len(cluster),
        })
    stops.sort(key=lambda p: p["started_at"])
    for n, p in enumerate(stops, 1):
        p["sequence"] = n
    return stops


def _trace(points: list[dict]) -> list[list[float]]:
    """Trace coordinates, thinned (removes points that moved < THIN_MIN_M)."""
    coords = [[round(points[0]["lon"], 6), round(points[0]["lat"], 6)]]
    for p in points[1:]:
        if haversine({"lat": coords[-1][1], "lon": coords[-1][0]}, p) >= THIN_MIN_M:
            coords.append([round(p["lon"], 6), round(p["lat"], 6)])
    if [round(points[-1]["lon"], 6), round(points[-1]["lat"], 6)] != coords[-1]:
        coords.append([round(points[-1]["lon"], 6), round(points[-1]["lat"], 6)])
    return coords


def _defaults_from_name(file_path: Path) -> tuple[str | None, str | None, str | None]:
    parts = file_path.stem.split("_")
    line = parts[1] if len(parts) > 1 else None
    direction = None
    via = None
    if len(parts) > 2 and parts[2] in ("outbound", "inbound"):
        direction = parts[2]
    if len(parts) > 3 and parts[3] in ("A", "B"):
        via = parts[3]
    return line, direction, via


def _merge_export(path: Path, line: str, direction: str, via: str | None,
                  features: list[dict], stats: dict, source: str) -> dict:
    """Reads/merges line geojson on site; replaces features of same direction."""
    if path.exists():
        doc = json.loads(path.read_text(encoding="utf-8"))
    else:
        doc = fc([], {"line": line, "updatedAt": None})
    doc.setdefault("features", [])
    doc["features"] = [f for f in doc["features"]
                       if (f.get("properties") or {}).get("direction") != direction]
    label = f"{direction}" + (f" · via {via}" if via else "")
    doc["features"].append(line_feature(
        [c for f in features if f["geometry"]["type"] == "LineString" for c in f["geometry"]["coordinates"]],
        {"type": "trace", "direction": direction, "via": via, "label": label,
         "source": source, "stats": stats}))
    doc["features"].extend(f for f in features if f["geometry"]["type"] == "Point")
    doc.setdefault("properties", {})
    doc["properties"]["line"] = line
    doc["properties"]["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return doc


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("gpx", help=".gpx file (tracks/raw/...)")
    ap.add_argument("--check", action="store_true", help="real parse+stats, nothing written")
    ap.add_argument("--export-bus", metavar="SITE_DIR",
                    help="exports/merges into SITE_DIR/geo/<line>.geojson (Map tab)")
    ap.add_argument("--line", help="line id on site (default: from filename)")
    ap.add_argument("--direction", choices=["outbound", "inbound"], help="default: from filename")
    ap.add_argument("--via", choices=["A", "B"], help="variant (Cravinhos only)")
    args = ap.parse_args()

    track_path = Path(args.gpx)
    if not track_path.is_file():
        print(f"✗ not found {track_path}")
        return 2

    line_def, direction_def, via_def = _defaults_from_name(track_path)
    line = args.line or line_def
    direction = args.direction or direction_def
    via = args.via or via_def

    try:
        points = parse_gpx(str(track_path))
        points = _clean(points)
        stats = _stats(points)
        stops = _detect_stops(points)
        coords = _trace(points)
    except GpxError as exc:
        print(f"✗ {track_path.name}: {exc}")
        return 3

    print(f"── {track_path.name} ──")
    print(f"  points: {stats['points']} · distance: {stats['distance_km']} km · "
          f"duration: {stats['duration_min']} min · moving: {stats['moving_min']} min")
    print(f"  avg speed: {stats['avg_speed_kmh']} km/h · max: {stats['max_speed_kmh']} km/h")
    print(f"  detected stops: {len(stops)}")
    for p in stops:
        hhmm = p["started_at"][11:16]
        print(f"    #{p['sequence']:02d} {hhmm} UTC · {p['duration_s']:>3}s · {p['point_count']} pts")

    if args.check:
        print("✓ --check: nothing written")
        return 0

    out_dir = track_path.parents[1] / "processed" if track_path.parent.name == "raw" else track_path.parent
    out_file = out_dir / f"{track_path.stem}.geojson"
    features = [line_feature(coords, {"type": "trace", "direction": direction, "via": via,
                                      "source": track_path.name})]
    features += [point_feature(p["lat"], p["lon"],
                               {"type": "stop", "direction": direction, **p})
                 for p in stops]
    doc = fc(features, {"source": track_path.name, "generated_at": datetime.now(timezone.utc).isoformat(),
                        "stats": stats})

    if args.export_bus:
        if not line or not direction:
            print("✗ export requires --line and --direction (or filename following convention)")
            return 2
        site = Path(args.export_bus)
        geo_dir = site / "geo"
        geo_dir.mkdir(parents=True, exist_ok=True)
        dest = geo_dir / f"{line}.geojson"
        doc_site = _merge_export(dest, line, direction, via, features, stats, track_path.name)
        dest.write_text(json.dumps(doc_site, ensure_ascii=False), encoding="utf-8")
        print(f"✓ exported → {dest} (direction '{direction}' replaced, stops added)")

    out_dir.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    print(f"✓ GeoJSON → {out_file}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
