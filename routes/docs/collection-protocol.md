# Collection protocol — route tracks

How to record complete trips operated by companies today (phase 1).
Objective: one GPX per trip, correctly named, with dwells at stops.

## App

**Primary: entregalocal iOS app, "Route" tab** — custom logger (`TrackRecorder.swift`), built specifically for this protocol:

- Choose line/direction/route variant on screen and **auto-names the file** following the convention below (zero typing errors);
- Best GPS with 30 m accuracy filter; stopped bus generates no points (gap = stop signal for pipeline);
- Background recording (blue banner) — screen can be locked; "Always" authorization enables this;
- When stopped: GPX in Documents → "Share" (AirDrop/WhatsApp/Files) → copy to `routes/tracks/raw/`;
- Nothing leaves the device automatically (privacy protection).

**Alternatives** (any app exporting GPX with timestamps works):
GPS Logger for Android (F-Droid; accuracy filter 15 m, interval 2 s, auto-detect enabled), OSMAnd (track recording, 3 s).

## Before boarding

1. Check battery ≥ 40% (a Cravinhos→RPP run takes ~40–50 min).
2. Note down (in the filename itself or a note): **line**, **direction** (`outbound` = from small town to Ribeirão; `inbound` = reverse), **variant** (`A`/`B` — Cravinhos only) and whether the trip had special notes in the timetable (e.g., "Departs 06:50 Jd. Alvorada").
3. Start recording **at the boarding stop** (not at home) — the start of the track marks the origin stop.
4. Phone in window/bag — quality doesn't matter much (accuracy filter takes care of it), the important thing is not leaving it off.

## Filename (convention — parsed by pipeline)

```
YYYY-MM-DD_line_direction_variant.gpx
2026-11-23_cravinhos_outbound_B.gpx
2026-11-23_jardinopolis_inbound.gpx         # jardinopolis has no variant
2026-11-23_cravinhos_outbound_A_alvorada.gpx  # free suffix for notes
```

Copy to `entregalocal/routes/tracks/raw/` (gitignored) and run:

```bash
python3 scripts/ingest_track.py tracks/raw/<file>.gpx --check
```

## What the pipeline expects from the track

- Timestamps in UTC or local (parser normalizes GPS offset).
- Real stops appear as **dwells** (stopped points ≥ 20 s, speed < 1.5 m/s). If the app records "auto-detect", the stopped bus generates no points — the time gap becomes the stop signal (parser handles both cases).
- One trip per file. Ran wrong? Delete and re-record — a dirty track is worse than a missing track.

## Desired coverage (phase 1 goals)

| Line/direction/variant | Minimum runs |
|---|---|
| cravinhos outbound A (Anhanguera) | 2 |
| cravinhos outbound B (Bonfim) | 2 |
| cravinhos inbound A | 2 |
| cravinhos inbound B | 2 |
| jardinopolis outbound (Direct) | 2 |
| jardinopolis outbound (São Francisco) | 1 |
| jardinopolis inbound | 2 |
| Districts (Jurucê/Bonfim, if boarding there) | optional |

Different times (peak vs. midday) are extremely valuable for phase 5 — note the time in the suffix when possible: `..._A_07h.gpx`.

## Enjoy the ride

- Field-confirm items `*` in site timetable (e.g., "Marginal da Permutal" at departures 16:00/17:00/17:30/18:10).
- Mentally note where the bus **actually stops** (official stop vs. flag stop) — detected track stops show both.
