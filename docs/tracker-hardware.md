# Hardware — Embedded Tracker

**Source**: Component research in a conversation with Gemini ("Solar Tracker
Project for Buses")

Technically relevant for both tracker use cases in the repo — nothing here is
purchased or decided yet.

## Where it fits in the product

| Use | How it helps | Reference |
|---|---|---|
| **Bus — phase 4 "live"** (`routes/`) | Fixed tracker on vehicle eliminates driver's phone: continuous position without depending on someone opening the app | `routes/README.md` (phases), `routes/docs/collection-protocol.md` |
| **Delivery — telemetry** | Optional complement to rider phone economic tracking (dedicated device doesn't touch battery requirement — but is extra hardware per vehicle) | `docs/architecture-concept.md` §5 |

⚠️ **LGPD/Privacy still applies**: vehicle/tracker location is also sensitive
data — consent/device registration fall under the same regime as conception
privacy section. Never log coordinates in plain text.

## Architecture (3 blocks)

```
[ GPS NEO-6M ]──┐
                ├─▶ [ ESP32 ]───▶ [ SIM800L / A7670SA ]───▶ MQTT/HTTP/SMS ─▶ server
[ MicroSD    ]──┘      ▲  ▲
                       │  └── step-down converter ◀── vehicle network (24V/12V)
                       └───── TP4056 ◀── 6V solar panel ◀▶ 18650 battery
```

1. **Processing/connectivity** — ESP32 + cellular module;
2. **Power** — solar + battery (night/parked autonomy) and/or vehicle network;
3. **Vehicle input** — voltage reduction with margin for alternator peaks.

## Components (Gemini research)

### Brain, GPS and Connectivity

| Component | Role | Notes |
|---|---|---|
| ESP32 (38-pin dev board) | Reads GPS, builds packet, controls modem | **deep sleep** is key for autonomy |
| GPS NEO-6M (GY-NEO6MV2) w/ antenna | Coordinates (~2.5 m) | external antenna helps inside metal body; saves config to EEPROM; free (receives satellites only) |
| SIM800L quad-band | Transmission via **2G/GPRS** | **V2.0 5V** version has TTL pins directly compatible with ESP32 (no divider); peaks up to **2A** |
| **A7670SA** (alternative) | **4G LTE Cat-1** + 2G fallback + **integrated GPS** | more expensive, but eliminates NEO-6M and shields against 2G shutdown |

### Power (Night / Parked Autonomy)

| Component | Role | Notes |
|---|---|---|
| Mini solar panel 6V / 1.2W (210 mA) | Daytime recharge | ideal voltage to charge lithium |
| TP4056 w/ dual protection | 18650 charge + discharge protection | input via USB-C/micro-USB 5V |
| 18650 3.7V cell (2600–3200 mAh) | Night autonomy | modem-safe: **LG INR18650MH1** (10A) and **Nitecore 3400 mAh** (internal protection); one good cell holds all night with deep sleep |

### Vehicle Input (Bus 24V / Car-Moto 12V)

| Component | Role | Notes |
|---|---|---|
| Step-down converter 6–24V→5V 3A (USB) | Vehicle network to charge | base |
| Step-down converter 9–36V→5V 5A | Robust alternative | handles peaks up to 36V (charging alternator) |
| 2× Schottky diode **1N5819** | Isolate solar panel × converter | one on each TP4056 input — prevents backfeed between sources |

### Offline Storage

| Component | Role |
|---|---|
| MicroSD (TF) module | Records weeks of coordinates; upload when finding known Wi-Fi (e.g., garage) — zero chip cost |

## Connectivity — How Data Arrives

- **MQTT (recommended)**: ESP32 publishes coordinates to self-hosted broker
  (Mosquitto on server — fits repo infra). Minimum data consumption, quick
  reconnection in tunnels/shadow areas, real-time delivery to web panel.
- **HTTP POST/GET**: direct call to an API endpoint. ⚠️ SIM800L struggles with
  modern TLS/HTTPS — prefer plain HTTP (closed mesh network) or gateway in
  front.
- **Emergency SMS**: fallback in highway without data — Google Maps link
  directly to phone.
- **"Own network" (LoRa) — discarded**: would require own antennas/gateways
  scattered along routes.

**Data recipe**: ESP32 reads lat/lon from GPS → minimal packet (JSON) → AT
commands via serial → SIM800L opens GPRS with carrier APN → broker/endpoint.
With ~20 MB/month plenty for sending every 15 s.

## SIM Cards and 2G Coverage

- **M2M multi-carrier** (tracker): connects to best network (Vivo/Claro/TIM)
  — avoids losing signal changing neighborhoods/cities. E.g., **M2M Multi-op
  20 MB** (tracker) and **Algar IoT 50 MB M2M chip** (telemetry, 50 MB/month).
- **2G in SP (2026-11)**: TIM and Claro keep 2G active in most places; **Vivo
  already shut down 2G in several locations**. Anatel suspended certification
  of new 2G/3G devices, but network keeps operating with no national shutdown
  date. **Test 2G signal on real route (Cravinhos↔RPP) before ordering** —
  or go straight to A7670SA.

## Assembly Precautions

1. **SIM800L**: 2A peaks during transmission — wire **directly to battery**
   (cell handles it: MH1 = 10A) with **1000 µF capacitor** in parallel; never
   draw from ESP32 pins.
2. **Heat**: lithium degrades/above 60 °C is risky — ventilated box, away from
   windshield and engine bay.
3. **Antenas**: vehicle metal body kills signal — external antennas (GPS and
   GSM, SMA connector) fixed to glass/lining with long cable.

## Open Decisions

- [ ] Prototype profile: **2G SIM800L** (real time, cheap) vs **offline
  MicroSD + garage Wi-Fi** (zero chip cost) vs **A7670SA 4G** (future proof).
- [ ] Operator/M2M chip and real coverage on route (field test).
- [ ] Ingestion format: tracker feeds `routes/` **collection protocol**
  (batch/GPX compatible with `scripts/ingest_track.py`) or own MQTT
  endpoint? (phase 4 defines)
- [ ] Delivery side: only come back here if phone economic tracking
  (`TrackingPolicy`) doesn't hit battery goals — hardware is plan B, doesn't
  replace app (privacy/consent still on rider).
