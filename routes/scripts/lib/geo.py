"""Geoutils for entregalocal routes — GPX parsing, distances, and GeoJSON.

Contract:
- parse_gpx(path) -> list[Point]; Point = dict(lat, lon, ele, t).
  Raises GpxError (empty file/no trkpt/no time) — failure never swallowed.
- haversine(a, b) -> meters between two Point (lat/lon only).
- line_feature(coords, props) / point_feature(lat, lon, props) / fc(features)
  -> GeoJSON dicts ready for json.dump.
- total_distance(points), speeds(points) -> list of m/s per segment.

stdlib-only (xml.etree + math) — no external dependencies.
"""

from __future__ import annotations

import math
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

EARTH_RADIUS_M = 6_371_000.0


class GpxError(Exception):
    """GPX unusable for the pipeline (no points, no time, malformed)."""


def parse_gpx(path: str) -> list[dict]:
    """Reads a GPX and returns points with lat/lon/ele/t (datetime with tzinfo)."""
    try:
        tree = ET.parse(path)
    except ET.ParseError as exc:
        raise GpxError(f"Invalid XML: {exc}") from exc
    root = tree.getroot()
    ns = ""
    if root.tag.startswith("{"):
        ns = root.tag.split("}", 1)[0] + "}"

    points: list[dict] = []
    for trkpt in root.iter(f"{ns}trkpt"):
        lat, lon = trkpt.get("lat"), trkpt.get("lon")
        if lat is None or lon is None:
            continue
        ele_el = trkpt.find(f"{ns}ele")
        t_el = trkpt.find(f"{ns}time")
        try:
            t = datetime.fromisoformat((t_el.text or "").strip()) if t_el is not None else None
        except ValueError as exc:
            raise GpxError(f"Invalid time in trkpt: {exc}") from exc
        if t is not None and t.tzinfo is None:
            t = t.replace(tzinfo=timezone.utc)
        points.append({
            "lat": float(lat),
            "lon": float(lon),
            "ele": float(ele_el.text) if ele_el is not None else None,
            "t": t,
        })
    if not points:
        raise GpxError("no <trkpt> found")
    if any(p["t"] is None for p in points):
        raise GpxError("trkpt without <time> — pipeline requires timestamps")
    points.sort(key=lambda p: p["t"])
    return points


def haversine(a: dict, b: dict) -> float:
    """Distance in meters between two points (lat/lon in degrees)."""
    la1, lo1, la2, lo2 = map(math.radians, (a["lat"], a["lon"], b["lat"], b["lon"]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(h))


def total_distance(points: list[dict]) -> float:
    return sum(haversine(a, b) for a, b in zip(points, points[1:]))


def speeds(points: list[dict]) -> list[float]:
    """Average speed (m/s) of each segment; time gaps become 0."""
    out = []
    for a, b in zip(points, points[1:]):
        dt = (b["t"] - a["t"]).total_seconds()
        if dt <= 0:
            out.append(0.0)
            continue
        out.append(haversine(a, b) / dt)
    return out


def line_feature(coords: list[list[float]], props: dict) -> dict:
    return {"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords}, "properties": props}


def point_feature(lat: float, lon: float, props: dict) -> dict:
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": props}


def fc(features: list[dict], props: dict | None = None) -> dict:
    out = {"type": "FeatureCollection", "features": features}
    if props:
        out["properties"] = props
    return out
