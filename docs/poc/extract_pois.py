#!/usr/bin/env python3
"""Extrai comércios de Cravinhos/SP do XML OSM (docs/artefatos/osm-cidade.xml)
para docs/poc/comercios.json — insumo do mapa e do deck de captação.

Uso: python3 docs/poc/extract_pois.py [osm.xml] [saida.json]
Exit: 0 ok · 1 args · 2 parse.
"""
import json
import sys
import xml.etree.ElementTree as ET
from collections import Counter

AMENITY = {"restaurant", "fast_food", "cafe", "pharmacy", "bar", "ice_cream", "fuel"}
SHOP = {
    "bakery", "supermarket", "butcher", "convenience", "greengrocer",
    "alcohol", "beverages", "deli", "pastry", "wine", "chocolate", "dairy",
    "seafood", "chemist", "cosmetics", "mobile_phone", "electronics",
    "hairdresser", "florist", "laundry", "optician", "jewelry", "gift",
    "sports", "bicycle", "car_repair", "car", "tobacco", "newsagent",
    "kiosk", "variety_store", "department_store", "stationery", "toys",
    "pet", "clothes", "shoes", "furniture", "hardware", "books", "farm",
}

# agrupamento para a narrativa do deck (quem costuma entregar)
GRUPOS = {
    "comida": {"restaurant", "fast_food", "cafe", "bar", "ice_cream",
               "shop:bakery", "shop:pastry", "shop:deli", "shop:butcher",
               "shop:greengrocer", "shop:convenience", "shop:supermarket"},
    "farmacia": {"pharmacy", "shop:chemist"},
    "mercado": {"shop:supermarket", "shop:convenience", "shop:greengrocer",
                "shop:butcher", "shop:bakery", "shop:dairy", "shop:seafood"},
    "outros": set(),
}
# supermercado/padaria contam em comida E mercado? Não — decisões limpas:
# comida = refeição pronta + padaria/doces; mercado = mercado/alimentos crus.


def grupo_de(cat: str) -> str:
    if cat in GRUPOS["comida"]:
        return "comida"
    if cat in GRUPOS["farmacia"]:
        return "farmacia"
    if cat in GRUPOS["mercado"]:
        return "mercado"
    return "outros"


def main() -> int:
    if len(sys.argv) > 3:
        print("uso: extract_pois.py [osm.xml] [saida.json]", file=sys.stderr)
        return 1
    osm = sys.argv[1] if len(sys.argv) > 1 else "docs/artefatos/osm-cidade.xml"
    saida = sys.argv[2] if len(sys.argv) > 2 else "docs/poc/comercios.json"

    try:
        root = ET.parse(osm).getroot()
    except ET.ParseError as e:
        print(f"erro parse {osm}: {e}", file=sys.stderr)
        return 2

    nodes = {
        n.get("id"): (float(n.get("lat")), float(n.get("lon")))
        for n in root.findall("node")
    }

    pois = []
    for el in root:
        if el.tag not in ("node", "way"):
            continue
        tags = {t.get("k"): t.get("v") for t in el.findall("tag")}
        if tags.get("name") is None:
            continue
        am, sh = tags.get("amenity"), tags.get("shop")
        cat = None
        if am in AMENITY:
            cat = am
        elif sh in SHOP:
            cat = "shop:" + sh
        if cat is None:
            continue

        if el.tag == "node":
            lat, lon = nodes[el.get("id")]
        else:
            pts = [nodes[r] for r in (n.get("ref") for n in el.findall("nd")) if r in nodes]
            if not pts:
                continue
            lat = sum(p[0] for p in pts) / len(pts)
            lon = sum(p[1] for p in pts) / len(pts)

        # telefone/whatsapp quando o OSM tem — útil na prospecção
        pois.append({
            "nome": tags["name"],
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "categoria": cat,
            "grupo": grupo_de(cat),
            "telefone": tags.get("phone") or tags.get("contact:phone"),
        })

    por_grupo = Counter(p["grupo"] for p in pois)
    por_cat = Counter(p["categoria"] for p in pois)
    resumo = {
        "total": len(pois),
        "por_grupo": dict(por_grupo),
        "por_categoria": dict(por_cat.most_common()),
    }
    json.dump(
        {"resumo": resumo, "comercios": sorted(pois, key=lambda p: p["nome"])},
        open(saida, "w", encoding="utf-8"),
        ensure_ascii=False,
        indent=1,
    )
    print(f"ok: {saida} — {len(pois)} comércios")
    for g, n in por_grupo.most_common():
        print(f"  {g}: {n}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
