"""Geoutilidades do rotaslocal — parse de GPX, distâncias e GeoJSON.

Contrato:
- parse_gpx(caminho) -> list[Ponto]; Ponto = dict(lat, lon, ele, t).
  Levanta GpxError (arquivo invazio/sem trkpt/sem tempo) — falha nunca engolida.
- haversine(a, b) -> metros entre dois Ponto (só lat/lon).
- feature_linha(coords, props) / feature_ponto(lat, lon, props) / fc(features)
  -> dicts GeoJSON prontos p/ json.dump.
- distancia_total(pontos), velocidades(pontos) -> lista de m/s por segmento.

stdlib-only (xml.etree + math) — sem dependências externas.
"""

from __future__ import annotations

import math
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

R_TERRA_M = 6_371_000.0


class GpxError(Exception):
    """GPX inutilizável para o pipeline (sem pontos, sem tempo, malformado)."""


def parse_gpx(caminho: str) -> list[dict]:
    """Lê um GPX e devolve pontos com lat/lon/ele/t (datetime c/ tzinfo)."""
    try:
        arvore = ET.parse(caminho)
    except ET.ParseError as exc:
        raise GpxError(f"XML inválido: {exc}") from exc
    raiz = arvore.getroot()
    ns = ""
    if raiz.tag.startswith("{"):
        ns = raiz.tag.split("}", 1)[0] + "}"

    pontos: list[dict] = []
    for trkpt in raiz.iter(f"{ns}trkpt"):
        lat, lon = trkpt.get("lat"), trkpt.get("lon")
        if lat is None or lon is None:
            continue
        ele_el = trkpt.find(f"{ns}ele")
        t_el = trkpt.find(f"{ns}time")
        try:
            t = datetime.fromisoformat((t_el.text or "").strip()) if t_el is not None else None
        except ValueError as exc:
            raise GpxError(f"time inválido em trkpt: {exc}") from exc
        if t is not None and t.tzinfo is None:
            t = t.replace(tzinfo=timezone.utc)
        pontos.append({
            "lat": float(lat),
            "lon": float(lon),
            "ele": float(ele_el.text) if ele_el is not None else None,
            "t": t,
        })
    if not pontos:
        raise GpxError("nenhum <trkpt> encontrado")
    if any(p["t"] is None for p in pontos):
        raise GpxError("trkpt sem <time> — o pipeline precisa de timestamps")
    pontos.sort(key=lambda p: p["t"])
    return pontos


def haversine(a: dict, b: dict) -> float:
    """Distância em metros entre dois pontos (lat/lon em graus)."""
    la1, lo1, la2, lo2 = map(math.radians, (a["lat"], a["lon"], b["lat"], b["lon"]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R_TERRA_M * math.asin(math.sqrt(h))


def distancia_total(pontos: list[dict]) -> float:
    return sum(haversine(a, b) for a, b in zip(pontos, pontos[1:]))


def velocidades(pontos: list[dict]) -> list[float]:
    """Velocidade média (m/s) de cada segmento; gaps temporais viram 0."""
    out = []
    for a, b in zip(pontos, pontos[1:]):
        dt = (b["t"] - a["t"]).total_seconds()
        if dt <= 0:
            out.append(0.0)
            continue
        out.append(haversine(a, b) / dt)
    return out


def feature_linha(coords: list[list[float]], props: dict) -> dict:
    return {"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords}, "properties": props}


def feature_ponto(lat: float, lon: float, props: dict) -> dict:
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": props}


def fc(features: list[dict], props: dict | None = None) -> dict:
    out = {"type": "FeatureCollection", "features": features}
    if props:
        out["properties"] = props
    return out
