#!/usr/bin/env python3
"""Mapa de prospecção: malha viária de Cravinhos + comércios com delivery.

Uso: python3 docs/poc/mapa_comercios.py [--clean]
  (default) → docs/poc/mapa-comercios.png  — USO INTERNO (pontos nomeados)
  --clean   → docs/poc/mapa-cidade.png      — só a malha, para o deck/slider
Exit: 0 ok · 1 dados de entrada ausentes.
"""
import json
import sys
import xml.etree.ElementTree as ET

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OSM = "docs/artefatos/osm-cidade.xml"
PRINCIPAL = "docs/poc/comercios.json"
COMPLEMENTO = "docs/poc/comercios-nominatim.json"
CLEAN = "--clean" in sys.argv
SAIDA = "docs/poc/mapa-cidade.png" if CLEAN else "docs/poc/mapa-comercios.png"

COR_GRUPO = {
    "comida": ("#e8590c", "Comida (restaurante, pizzaria, lanche, padaria)"),
    "farmacia": ("#2f9e44", "Farmácia"),
    "mercado": ("#1971c2", "Mercado / mercearia"),
    "outros": ("#868e96", "Outros comércios"),
}
ESTILO_VIA = {
    "motorway": ("#d94f00", 1.6), "trunk": ("#d94f00", 1.6),
    "primary": ("#e8927b", 1.3), "secondary": ("#f0c9a0", 1.1),
    "tertiary": ("#f5deb3", 0.9), "residential": ("#cccccc", 0.45),
    "living_street": ("#cccccc", 0.45), "unclassified": ("#c8c8c8", 0.5),
    "service": ("#b0b0b0", 0.3),
}


def main() -> int:
    principal = []
    if not CLEAN:
        try:
            principal = json.load(open(PRINCIPAL, encoding="utf-8"))["comercios"]
        except FileNotFoundError:
            print(f"falta {PRINCIPAL} — rode extract_pois.py antes", file=sys.stderr)
            return 1

    # complemento nominatim: só nomes ainda não presentes (interno; nunca no clean)
    if not CLEAN:
        vistos = {c["nome"] for c in principal}
        try:
            comp = json.load(open(COMPLEMENTO, encoding="utf-8"))
        except FileNotFoundError:
            comp = {}
        for nome, p in comp.items():
            if nome in vistos:
                continue
            principal.append({
                "nome": nome, "lat": p["lat"], "lon": p["lon"],
                "grupo": "comida" if p.get("tipo") in ("restaurant", "fast_food", "cafe") else "outros",
                "categoria": p.get("tipo", ""), "telefone": None,
            })

    root = ET.parse(OSM).getroot()
    nodes = {n.get("id"): (float(n.get("lon")), float(n.get("lat"))) for n in root.findall("node")}

    fig, ax = plt.subplots(figsize=(13, 13), dpi=150)
    fig.patch.set_facecolor("#101418")
    ax.set_facecolor("#101418")
    for w in root.findall("way"):
        tg = {t.get("k"): t.get("v") for t in w.findall("tag")}
        estilo = ESTILO_VIA.get(tg.get("highway", ""))
        if not estilo:
            continue
        pts = [nodes[nd.get("ref")] for nd in w.findall("nd") if nd.get("ref") in nodes]
        if len(pts) < 2:
            continue
        xs, ys = zip(*pts)
        ax.plot(xs, ys, color=estilo[0], lw=estilo[1], zorder=1, solid_capstyle="round")

    por_grupo: dict[str, list] = {}
    for c in principal:
        por_grupo.setdefault(c["grupo"], []).append(c)
    for grupo, cor_legenda in (COR_GRUPO.items() if not CLEAN else []):
        itens = por_grupo.get(grupo, [])
        if not itens:
            continue
        xs = [c["lon"] for c in itens]
        ys = [c["lat"] for c in itens]
        ax.scatter(xs, ys, s=90, color=cor_legenda[0], edgecolors="white",
                   linewidths=1.1, zorder=5, label=cor_legenda[1])
        for c in itens:
            ax.annotate(
                c["nome"], (c["lon"], c["lat"]), xytext=(6, 5),
                textcoords="offset points", fontsize=7.2, color="white",
                zorder=6,
            )

    if not CLEAN:
        n = len(principal)
        ax.set_title(f"Cravinhos · SP — {n} comércios mapeados ({len(por_grupo.get('comida', []))} de comida)",
                     color="white", fontsize=15, pad=14)
        ax.text(0.01, 0.012,
                "Malha: 377 km · 33.281 hab (Censo 2022) · Pontos: OpenStreetMap (ODbL) — o OSM nomeia parte dos comércios; o piloto completa o cadastro real",
                transform=ax.transAxes, color="#8a929c", fontsize=7.5)
        leg = ax.legend(loc="upper right", fontsize=9, framealpha=0.25, facecolor="#101418", edgecolor="#3a4149")
        for t in leg.get_texts():
            t.set_color("white")
    else:
        # clean (deck): só a cidade — o título e as fontes ficam no slide
        ax.set_xticks([])
        ax.set_yticks([])
    ax.tick_params(colors="#8a929c", labelsize=7)
    for s in ax.spines.values():
        s.set_color("#3a4149" if not CLEAN else "#101418")
    ax.set_aspect(1 / 0.925)
    lons = [p[0] for p in nodes.values()]; lats = [p[1] for p in nodes.values()]
    import statistics
    cx, cy = statistics.median(lons), statistics.median(lats)
    ax.set_xlim(cx - 0.048, cx + 0.048)
    ax.set_ylim(cy - 0.040, cy + 0.040)
    fig.tight_layout()
    fig.savefig(SAIDA, facecolor=fig.get_facecolor())
    print(f"ok: {SAIDA}" + (f" ({n} comércios)" if not CLEAN else " (clean)"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
