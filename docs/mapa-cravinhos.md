# Mapa de Cravinhos — dados e regeneração

Fonte: OpenStreetMap (ODbL, © contribuidores). Artefatos em `artefatos/`.

| Artefato | Conteúdo |
|---|---|
| `cravinhos-mapa.png` | mapa visual da malha (1056 vias desenhadas) |
| `osm-cidade.xml` | XML da API 0.6 com a sede urbana + entorno (bbox `-47.770,-21.375,-47.690,-21.305`) |
| `poly.json` | polígono do município (relation OSM 297946, via Nominatim) |
| `transcript-ideia-2026-11-21.json` | transcript do áudio de origem da ideia |
| `ideia-original.ogg` | áudio original (WhatsApp, 88 s) |

## Números da cidade (malha no bbox da sede)

- ~1116 vias mapeadas: 718 residenciais, 98 unclassified, 45 terciárias,
  22 primárias, 18 secundárias (+ service/footway/…)
- 514 vias com nome
- **377 km de extensão total** (183 km residencial; ~37 km de eixos
  primária/secundária/terciária/motorway — SP-333 e acessos)
- Sede: centróide ≈ `-21.342, -47.731` (município: lat -21.428…-21.196,
  lon -47.907…-47.630)

Implicação de produto: o grafo inteiro cabe em memória — OSRM local é
leve e a matriz de tempos entre quaisquer pontos da cidade é resposta
sub-segundo.

## Como regenerar

⚠️ Na rede do dev-workstation, **Overpass API e mirrors respondem vazio/406** —
usar a **API 0.6 direta**, que funciona:

```bash
# 1. polígono do município (Nominatim)
curl -A "entregalocal/0.1 (dev local)" \
  "https://nominatim.openstreetmap.org/search?q=Cravinhos,+SP&format=json&limit=1&polygon_geojson=1" \
  -o poly.json

# 2. malha da sede (XML OSM completo; limite da API: 0.25 grau² / 50k elementos)
curl -A "entregalocal/0.1 (dev local)" \
  "https://api.openstreetmap.org/api/0.6/map?bbox=-47.770,-21.375,-47.690,-21.305" \
  -o osm-cidade.xml
```

O mapa PNG foi gerado com matplotlib a partir do XML (tipos de via por
cor/espessura; estilo dark). Regenerar: reescrever o parser é trivial —
`way/nd → node(lat,lon)`, plot por `highway`.

Para o **roteamento**, o grafo OSRM usa o .osm.pbf do município inteiro
(extract do polígono) — ver `infra/osrm/README.md`.
