# entregalocal · mobile (KMP)

Courier mobile app — local deliveries in Cravinhos/SP. Kotlin Multiplatform with
**dual native UI**: shared Kotlin library (domain + tracking policy + API client)
and per-OS native UI (Compose on Android, SwiftUI on iOS).
Complete design decision: [`../../docs/mobile-kmp-decision.md`](../../docs/mobile-kmp-decision.md).

## Structure

```
apps/mobile/
├── shared/    # KMP (br.com.entregalocal.shared): TrackingPolicy ⭐, DTOs 1:1
│              # with NestJS API, ApiClient (Ktor). Pure and testable on host.
│              # cocoapods plugin: generates shared.podspec + static framework for iOS.
├── android/   # Kotlin + Compose app (br.com.entregalocal.motoboy) — REAL tracking
└── ios/       # Swift/SwiftUI app + CoreLocation/CMMotion adapters (ios/README.md)
```

The Gradle root is **this directory** (`apps/mobile/`): `settings.gradle.kts`
includes `:shared` and `:android`; the version catalog is located at
`gradle/libs.versions.toml`.

## Policy tests (fast, on host)

```bash
cd apps/mobile
./gradlew :shared:jvmTest
```

`TrackingPolicy` is pure (no platform, no clock, no IO) — the tests
in `shared/src/commonTest/` cover the state machine once for
both operating systems.

## Opening Android

Android Studio → **Open** → select `apps/mobile/` (the Gradle root, not the
entire repo). Run the `android` configuration (module `:android`,
`MainActivity`). Requires compileSdk 35 (minSdk 26). Command-line build:

```bash
./gradlew :android:assembleDebug
```

> Note: To configure the Android SDK path, set the `ANDROID_HOME` environment
> variable or create a `local.properties` file with `sdk.dir=/path/to/sdk` (ignored by git).

## Battery-efficient tracking (level 0 requirement)

The heart of the app is `TrackingPolicy` (`shared/`): platform events →
GPS/upload commands, aiming to eliminate constant GPS + radio + wake
locks (`docs/architecture-concept.md` §5).

**Measurable battery goals: `<3–4%/h` in active route, `<1%/h` idle**
(telemetry collects `batteryLevel`; this metric becomes a shift report on the
dashboard).

### Current state of the Android app (real tracking)

- "Today's shift" screen (dark mode) observing `TrackingBus`.
- **Foreground service** (`FOREGROUND_SERVICE_LOCATION`) executing the policy
  with FusedLocationProvider, GeofencingClient (~100 m per stop),
  ActivityRecognition, and battery monitoring — batch upload every 2–5 min with retry queue.
- Runtime permissions requested upon starting the shift.

### Next phase

- Real stops via `ApiClient.todayRoute` (currently mocked) + courier login.
- Persistent telemetry queue (SQLDelight; currently in-memory).
- Launcher icons (intentionally omitted in the skeleton).

## iOS (SwiftUI)

App in `ios/` consuming the `shared` framework via CocoaPods (podspec generated
by Gradle). Compilation requires macOS — see `ios/README.md` for steps on the
Mac mini (`./gradlew :shared:podspec` → `pod install` → `xcodegen` → open).

