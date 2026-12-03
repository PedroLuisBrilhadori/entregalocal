# Decision: Native Mobile with KMP (2026-11-21)

> Origin: Research session report brought by the maintainer ("Native mobile
> strategy for entregalocal"). Decision accepted and applied on 2026-11-21 —
> replaces initial Expo skeleton.

## Decision

**Kotlin Multiplatform (KMP) with dual native UI**: 100% native app per OS
(Kotlin/Compose on Android, Swift/SwiftUI on iOS) with shared Kotlin lib
compiling for both platforms (Kotlin/Native on iOS). No intermediate UI engine
(Flutter) nor JS bridge (React Native) — the critical product requirement
(**tracking that doesn't drain battery**) depends on low-level platform APIs,
and KMP keeps these layers 100% native.

## Shared Lib Layout (`apps/mobile/shared/`)

Principle: **all business decisions in shared pure Kotlin; all native hardware
execution per platform, connected via expect/actual.** Rules tested once,
running identically on both OSs.

| Layer | Where | Content |
|---|---|---|
| Domain | shared (pure) | models (Order, Route, RouteStop, DeliveryEvent), delivery state machine |
| **Tracking policy** ⭐ | shared (pure) | adaptive sampling: events (movement, geofence, battery 15%, live request) → commands (GPS on/off, rate 20s/5s/60s, upload). Core of battery efficiency — pure, tested in `commonTest` |
| Telemetry store | shared | local queue (SQLDelight in production; `ApiClient.PointStore` interface) + batch upload with retry/backoff |
| API client | shared | Ktor + 1:1 DTOs with NestJS API (single contract — cross-app rule) |
| Location/Geofence/Activity | native | Android: FusedLocationProvider, GeofencingClient, ActivityRecognition, Foreground Service · iOS: CoreLocation (CLRegion), CMMotionActivity, background modes |
| UI | native | Android: Compose · iOS: SwiftUI (rider screens are simple) |

## Rejected Alternative

**Compose Multiplatform** (single UI for both OSs): less code, but iOS UI
ceases to be true SwiftUI and background location interop gets bulkier.
Reevaluate only if the end customer app ever goes native (then shared UI
pays off).

## Structure and Order

```
apps/mobile/
├── shared/     # KMP: domain + tracking-policy + telemetry + api-client
├── android/    # Kotlin + Compose app (start HERE)
└── ios/        # Swift + SwiftUI app (phase 2; consumes shared via framework)
```

Execution order: (1) API DTOs first (3 fronts move freely); (2) shared KMP with
tracking policy + tests; (3) Android; (4) web in parallel; (5) iOS reusing
everything.

## Why Android First

Interior rider ≈ 100% Android. With KMP structured from day 1, iOS later gets
only UI + `actual` adapters, zero logic rewrite.

## Pending items (2026-11-21)

- [ ] Real Foreground Service on Android (current skeleton validates policy
      with simulated events) + native geofence + activity recognition
- [ ] iOS toolchain (macOS) — phase 2
- [ ] SQLDelight as production PointStore
