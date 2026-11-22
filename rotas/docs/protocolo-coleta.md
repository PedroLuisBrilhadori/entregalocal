# Protocolo de coleta — tracks dos trajetos

Como gravar os trajetos completos que as companhias fazem hoje (fase 1).
Objetivo: um GPX por viagem, nomeado certo, com dwells nas paradas.

## App

**Primária: o app do entregalocal (iOS), aba "Trajeto"** — logger próprio
(`TrackRecorder.swift`), feito exatamente para este protocolo:

- Escolhe linha/sentido/via na tela e **nomeia o arquivo sozinho** na
  convenção abaixo (zero erro de digitação);
- GPS Best com filtro de acurácia 30 m; ônibus parado não gera ponto
  (gap = sinal de parada para o pipeline);
- Grava em background (barra azul) — pode travar a tela; a autorização
  "Always" libera isso;
- Ao parar: GPX em Documentos → "Compartilhar" (AirDrop/WhatsApp/Arquivos)
  → copiar p/ `rotas/tracks/raw/`;
- Nada sai do aparelho sozinho (LGPD).

**Alternativas** (qualquer app que exporte GPX com timestamps serve):
GPS Logger for Android (F-Droid; accuracy filter 15 m, intervalo 2 s,
auto-detect ligado), OSMAnd (gravação de trilha, 3 s).

## Antes de embarcar

1. Conferir bateria ≥ 40% (uma corrida Cravinhos→RPP dura ~40–50 min).
2. Anotar (no próprio nome do arquivo ou numa nota): **linha**, **sentido**
   (ida = da cidade pequena pra Ribeirão; volta = o contrário), **via**
   (A/B — só Cravinhos) e se a viagem tinha observação especial no quadro
   (ex.: "Sai 06:50 Jd. Alvorada").
3. Iniciar a gravação **no ponto de embarque** (não em casa) — o começo do
   track marca a parada de origem.
4. Celular na janela/bolsa — qualidade não importa muito (filtro de acurácia
   cuida), o que importa é não esquecer ligado.

## Nome do arquivo (convenção — o pipeline parseia)

```
AAAA-MM-DD_linha_sentido_via.gpx
2026-11-23_cravinhos_ida_B.gpx
2026-11-23_jardinopolis_volta.gpx        # jardinopolis não tem via
2026-11-23_cravinhos_ida_A_alvorada.gpx  # sufixo livre p/ obs
```

Copiar para `entregalocal/rotas/tracks/raw/` (gitignored) e rodar:

```bash
python3 scripts/ingestar_track.py tracks/raw/<arquivo>.gpx --check
```

## O que o pipeline espera do track

- Timestamps em UTC ou local (o parser normaliza o offset do GPS).
- Paradas reais aparecem como **dwell** (pontos parados ≥ 20 s, velocidade
  < 1,5 m/s). Se o app grava "auto-detect", o ônibus parado não gera ponto —
  o gap temporal vira o sinal da parada (o parser trata os dois casos).
- Uma viagem por arquivo. Rodou errado? Apague e regrave — track sujo é pior
  que track ausente.

## Cobertura desejada (metas da fase 1)

| Linha/sentido/via | Mínimo de corridas |
|---|---|
| cravinhos ida A (Anhanguera) | 2 |
| cravinhos ida B (Bonfim) | 2 |
| cravinhos volta A | 2 |
| cravinhos volta B | 2 |
| jardinopolis ida (Direto) | 2 |
| jardinopolis ida (São Francisco) | 1 |
| jardinopolis volta | 2 |
| Distritos (Jurucê/Bonfim, se embarcar neles) | opcional |

Horários diferentes (pico vs. meio-dia) valem ouro para a fase 5 — anote o
horário no sufixo quando der: `..._A_07h.gpx`.

## Aproveite a corrida

- Confirmar em campo os itens `*` do quadro do site (ex.: "Marginal da
  Permutal" nas saídas 16:00/17:00/17:30/18:10).
- Marcar mentalmente onde o ônibus **realmente para** (ponto oficial vs.
  "bandeirada") — as paradas detectadas do track mostram os dois.
