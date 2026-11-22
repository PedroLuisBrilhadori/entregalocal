# rotas/ — traçados, paradas e posição dos ônibus da região

Módulo do **entregalocal** (monorepo — decisão 2026-11-22: entregas e rotas
compartilham plataforma; ver `docs/concepcao.md`). PoC para o transporte
coletivo intermunicipal (Rápido D'Oeste / Ribe Transporte): tracks GPS →
traçado + paradas → mapa por linha no
[transit.example.com](https://transit.example.com) → (futuro) posição ao vivo
dos veículos e otimização de tabela.

## Fases

| Fase | O que | Status |
|---|---|---|
| 1. Coleta | Gravar trajeto com o **app iOS** (aba "Registrar trajeto") — logger próprio; alternativa: qualquer app GPX | ▶ app pronto (PoC); corridas pendentes |
| 2. Processamento | Track GPX → traçado + paradas (`scripts/ingestar_track.py`) | ✅ testado com track sintético |
| 3. Mapa por linha | export → `onibus/site/geo/<linha>.geojson` → aba Mapa | ✅ PoC no ar |
| 4. Ao vivo | Telemetria do motorista (TrackingPolicy do `apps/mobile/shared`) → posição + ETA | ⬜ |
| 5. Otimização | Telemetria acumulada → tempos reais/cobertura → ajuste de tabela | ⬜ |

## Pipeline (fase 2)

```bash
cd rotas/

# 0) gerar um track sintético p/ testar o pipeline (pula se tiver GPX real)
python3 scripts/gerar_track_sintetico.py --check
python3 scripts/gerar_track_sintetico.py

# 1) inspecionar um track (read-only: parse + stats de verdade, nada escrito)
python3 scripts/ingestar_track.py tracks/raw/<arquivo>.gpx --check

# 2) processar → GeoJSON com traçado + paradas + estatísticas
python3 scripts/ingestar_track.py tracks/raw/<arquivo>.gpx

# 3) exportar p/ o site do cidadão (aba Mapa)
python3 scripts/ingestar_track.py tracks/raw/<arquivo>.gpx \
  --exportar-onibus ../onibus/site --linha cravinhos --sentido ida
```

Saída: `tracks/processados/<arquivo>.geojson` (FeatureCollection: LineString
`tipo=tracado` + Points `tipo=parada` com duração, + `properties.stats`).

## Estrutura

```
docs/protocolo-coleta.md   # como gravar os tracks (app iOS, nomenclatura)
scripts/                   # pipeline stdlib-only (sem dependências)
tracks/raw/                # GPX brutos (gitignored — dado pessoal de localização)
tracks/processados/        # GeoJSON processados (gitignored; export vai p/ onibus)
infra/osrm/                # OSRM self-hosted p/ map-matching (fase 2 refinada)
```

## LGPD

Track bruto é **dado pessoal de localização** — fica local (`tracks/raw`,
gitignored). O que vira público é o agregado: traçado da linha e pontos de
parada (sem identificar passageiro/motorista). Telemetria futura de motorista:
consentimento explícito, trajeto bruto retido 30–90 dias, agregados ficam.
