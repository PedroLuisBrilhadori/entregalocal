# Cravinhos Map — Data and Regeneration

Source: OpenStreetMap (ODbL, © contributors). Artifacts in `artefatos/`.

| Artifact | Content |
|---|---|
| `osm-cidade.xml` | API 0.6 XML with urban center + surroundings (bbox `-47.770,-21.375,-47.690,-21.305`) |
| `poly.json` | Municipal polygon (OSM relation 297946, via Nominatim) |

## City Numbers (network in urban center bbox)

- ~1116 mapped ways: 718 residential, 98 unclassified, 45 tertiary,
  22 primary, 18 secondary (+ service/footway/…)
- 514 named ways
- **377 km total length** (183 km residential; ~37 km primary/secondary/
  tertiary/motorway axes — SP-333 and accesses)
- Center: centroid ≈ `-21.342, -47.731` (municipality: lat -21.428…-21.196,
  lon -47.907…-47.630)

Product implication: entire graph fits in memory — local OSRM is lightweight
and time matrix between any points in the city is sub-second response.

## How to Regenerate

⚠️ In some restricted environments, **Overpass API and mirrors return empty/406** — use
**direct API 0.6**, which works:

```bash
# 1. municipal polygon (Nominatim)
curl -A "entregalocal/0.1 (dev local)" \
  "https://nominatim.openstreetmap.org/search?q=Cravinhos,+SP&format=json&limit=1&polygon_geojson=1" \
  -o poly.json

# 2. urban center network (complete OSM XML; API limit: 0.25 deg² / 50k elements)
curl -A "entregalocal/0.1 (dev local)" \
  "https://api.openstreetmap.org/api/0.6/map?bbox=-47.770,-21.375,-47.690,-21.305" \
  -o osm-cidade.xml
```

For **routing**, the OSRM graph uses the whole municipality `.osm.pbf`
(polygon extract) — see `infra/osrm/README.md`.
