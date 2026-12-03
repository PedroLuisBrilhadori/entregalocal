import CoreLocation
import CoreMotion
import Foundation
import UIKit
import shared

// NATIVE HEART of iOS — mirror of Android `TrackingForegroundService.kt`.
// All state/rate decisions live in shared `TrackingPolicy` (KMP, pure,
// tested in commonTest); this service only reports platform events and
// executes emitted commands. It NEVER bypasses the policy (design §5).
//
// Policy threading contract ("single actor"): ALL onEvent calls happen on
// the main thread — CLLocationManager delegate created on main, CMMotionActivity
// updates delivered on .main, battery notifications on .main, timers on main.
// Upload runs on a utility queue (never touches the policy; results return to
// main). `applyEvent` asserts this to catch violations.
//
// BATTERY (non-negotiable rule, §5): no extra features — GPS is only enabled
// in states with config (MOVING/LIVE/RESERVE, decided by the policy);
// STOPPED = stopUpdatingLocation + geofence (~free). Coarse desiredAccuracy
// (kCLLocationAccuracyHundredMeters) outside live mode allows cell/Wi-Fi fixes,
// analogous to Fused BALANCED.

// MARK: - state published for UI (pure Swift — the View NEVER touches the framework)

enum UiTrackingState {
    case stopped
    case moving
    case live
    case reserve
}

struct TrackingUiState {
    var shiftActive = false
    var state: UiTrackingState = .stopped
    var configDescription = "GPS off · geofence handles arrival"
    var pointsInQueue = 0
    /// fraction 0..1 read from UIDevice; nil before first reading
    var battery: Float?
    var inReserve = false
    /// live mode TTL in epoch-ms (0 = no active live mode)
    var liveUntilMs: Int64 = 0
    var log: [String] = []
}

// MARK: - service

final class TrackingService: NSObject, ObservableObject, CLLocationManagerDelegate {

    @Published private(set) var ui = TrackingUiState()

    // ---- source of truth (shared KMP) and collaborators ----

    private let policy = TrackingPolicy() // battery reserve default = 0.20 (BATTERY_RESERVE_THRESHOLD)
    private let store = TrackingStore()
    private let api: ApiClient
    private let locationManager = CLLocationManager()
    private let motionManager = CMMotionActivityManager()

    // TODO(config): baseUrl per environment — simulator shares Mac network
    // (localhost reaches the host); physical device uses the LAN IP.
    private enum Constants {
        static let baseUrlDev = "http://localhost:3000"
        /// Mirror TrackingForegroundService.kt — keep both in sync.
        static let geofenceRadiusM: CLLocationDistance = 100
        static let defaultLiveTtlMs: Int64 = 90_000
        static let uploadIntervalS: TimeInterval = 3 * 60 // §5: 2–5 min batch
        static let batchSize = 200
        static let uploadTimeoutS: TimeInterval = 15
        /// TODO(login): real courierId (authentication)
        static let mockCourierId = "courier-mock-1"
        /// Stationary requires 2 consecutive readings (~30s each) to become "stopped"
        /// — same anti-jitter rule as ActivityReceiver.kt
        static let consecutiveStoppedReadings = 2
        static let logMaxLines = 40
    }

    // ---- internal state ----

    private var shiftActive = false
    private var pendingShiftAfterPermission = false

    /// TIME-based sampling gate (see enableGps): timestamp of the last accepted fix.
    private var lastAcceptedFixMs: Int64 = 0
    private var samplingIntervalMs: Int64 = 20_000

    private var lastBatteryLevel: Float?
    private var lastBatteryPct = -1
    private var consecutiveStationaryCount = 0

    private var uploadTimer: Timer?
    private var ttlWorkItem: DispatchWorkItem?
    private var batteryObservers: [NSObjectProtocol] = []
    private var uploadInFlight = false
    private var uploadPending = false

    // MARK: init

    override init() {
        // Kotlin default args become overloads in the Obj-C header (Kotlin 2.1):
        // `ApiClient(baseUrl:client:)` with default `client` is not constructible in
        // Swift (Ktor HttpClient is impractical to instantiate here) — the
        // `initWithBaseUrl:` overload is the path. See README checklist on Mac.
        api = ApiClient(baseUrl: Constants.baseUrlDev)
        super.init()
        locationManager.delegate = self // callbacks on main runloop (where the manager was created)
    }

    // MARK: public API for UI

    /// Start shift: handles staged permissions (WhenInUse first, upgrade to
    /// Always later — background tracking and geofences require Always; iOS
    /// shows the upgrade prompt after first use).
    func startShift() {
        switch locationManager.authorizationStatus {
        case .notDetermined:
            pendingShiftAfterPermission = true
            locationManager.requestAlwaysAuthorization()
        case .authorizedWhenInUse, .authorizedAlways:
            beginShift()
        case .denied, .restricted:
            log("location permission DENIED — enable in Settings; shift not started")
        @unknown default:
            log("unknown permission status — shift not started")
        }
    }

    /// End shift: applies ShiftEnded (final SendBatch) and disarms
    /// GPS/geofence/motion/timers. Final upload remains in flight; failure = queue preserved.
    func endShift() {
        guard shiftActive else { return }
        shiftActive = false // before the event, same as Android
        applyEvent("ShiftEnded", eventShiftEnded())
        disarmSensors()
        publish()
    }

    // ---- forced events (debug) — real ones come from geofence/motion/battery ----
    // Only take effect while the shift is active (same guard as Android).

    func debugLive90s() {
        applyIfShiftActive("LiveRequested(90s)") { eventLiveRequested(ttlMs: Constants.defaultLiveTtlMs) }
    }

    func debugArrivedAtStop() {
        applyIfShiftActive("ArrivedAtStop(debug)") { eventArrivedAtStop() }
    }

    func debugDepartedStop() {
        applyIfShiftActive("DepartedStop(debug)") { eventDepartedStop() }
    }

    private func beginShift() {
        guard !shiftActive else { return } // Duplicate start: idempotent
        shiftActive = true
        observeBattery()
        armGeofences()
        startMotion()
        startUploadLoop()
        applyEvent("ShiftStarted", eventShiftStarted())
        readBattery() // triggers BatteryLevel right at start (battery reserve is tier 0)
    }

    /// Disables EVERYTHING that consumes battery; safe to call multiple times.
    private func disarmSensors() {
        ttlWorkItem?.cancel()
        ttlWorkItem = nil
        uploadTimer?.invalidate()
        uploadTimer = nil
        locationManager.stopUpdatingLocation()
        locationManager.monitoredRegions.forEach { locationManager.stopMonitoring(for: $0) }
        motionManager.stopActivityUpdates()
        batteryObservers.forEach(NotificationCenter.default.removeObserver)
        batteryObservers = []
        UIDevice.current.isBatteryMonitoringEnabled = false
        lastAcceptedFixMs = 0
        consecutiveStationaryCount = 0
    }

    // MARK: policy execution (ALWAYS on main)

    /// Applies an event to the policy and executes the emitted commands.
    private func applyEvent(_ label: String, _ event: TrackingEvent) {
        assert(Thread.isMainThread, "policy requires single-actor: all onEvent calls on main thread")
        let commands = policy.onEvent(event: event, nowMs: nowMs())
        let actions = commands.map { describeCommand($0) }.joined(separator: ", ")
        log("\(label) → \(actions.isEmpty ? "no commands" : actions)")
        commands.forEach { executeCommand($0) }
        rescheduleLiveTtl()
        publish()
    }

    private func applyIfShiftActive(_ label: String, _ event: () -> TrackingEvent) {
        guard shiftActive else {
            log("\(label) ignored — shift is not active")
            return
        }
        applyEvent(label, event())
    }

    private func executeCommand(_ command: TrackingCommand) {
        // Kotlin sealed interface → Obj-C subclasses; dispatch by cast.
        if let enable = command as? TrackingCommandEnableGps {
            enableGps(config: enable.config)
        } else if command is TrackingCommandDisableGps {
            disableGps()
        } else if let send = command as? TrackingCommandSendBatch {
            triggerUpload(reason: send.reason)
        }
    }

    private func describeCommand(_ command: TrackingCommand) -> String {
        if let enable = command as? TrackingCommandEnableGps {
            let extra = enable.config.immediateUpload ? " · immediate upload" : ""
            return "EnableGps(\(enable.config.timeIntervalS)s \(accuracyName(enable.config.accuracy))\(extra))"
        }
        if command is TrackingCommandDisableGps { return "DisableGps" }
        if let send = command as? TrackingCommandSendBatch { return "SendBatch(\(send.reason))" }
        return "command?"
    }

    private func accuracyName(_ accuracy: GpsAccuracy) -> String {
        accuracy == GpsAccuracy.HIGH ? "HIGH" : "BALANCED"
    }

    /// (Re)configures CLLocationManager at the state's rate. TIME-BASED SAMPLING
    /// STRATEGY (CLLocationManager has NO interval setting, unlike Android
    /// FusedLocation): we keep startUpdatingLocation() running and the gate in
    /// didUpdateLocations DROPS fixes arriving before the state interval
    /// (20s / 5s / 60s) — lastAcceptedFixMs. Battery savings come from
    /// desiredAccuracy: HundredMeters (≈BALANCED) lets hardware use cell/Wi-Fi;
    /// Best (≈HIGH) is only used in live mode, which has a short TTL.
    private func enableGps(config: TrackingConfig) {
        locationManager.stopUpdatingLocation() // reconfiguring without stopping = two rates running (battery!)
        guard hasLocationPermission() else {
            log("NO location permission — GPS not started (revoked mid-shift?)")
            return
        }
        locationManager.desiredAccuracy = config.accuracy == GpsAccuracy.HIGH
            ? kCLLocationAccuracyBest
            : kCLLocationAccuracyHundredMeters
        locationManager.distanceFilter = kCLDistanceFilterNone // gate is by time, not distance
        locationManager.activityType = .otherNavigation // motorcycle: navigation without highway-snap assumption
        locationManager.pausesLocationUpdatesAutomatically = false // policy handles pausing (STOPPED)
        locationManager.allowsBackgroundLocationUpdates = true // requires UIBackgroundModes location (enabled)
        locationManager.showsBackgroundLocationIndicator = true // LGPD transparency: blue bar when in use
        samplingIntervalMs = config.timeIntervalS * 1_000
        lastAcceptedFixMs = 0 // new regime: accept first fix right away
        locationManager.startUpdatingLocation()
    }

    private func disableGps() {
        locationManager.stopUpdatingLocation() // geofences keep monitoring
    }

    private func hasLocationPermission() -> Bool {
        switch locationManager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: return true
        default: return false
        }
    }

    /// Schedules/unschedules LiveExpired firing according to policy.liveUntilMs.
    /// Policy revalidates the deadline on fire (extended renewal = no-op), so
    /// cancel+reschedule on every event is safe.
    private func rescheduleLiveTtl() {
        ttlWorkItem?.cancel()
        let remainingMs = policy.liveUntilMs - nowMs()
        guard remainingMs > 0 else { return }
        let item = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.applyIfShiftActive("LiveExpired(timer)") { self.eventLiveExpired() }
        }
        ttlWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(Int(remainingMs)), execute: item)
    }

    // MARK: CLLocationManagerDelegate — location fixes

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard shiftActive else { return }
        var accepted = 0
        for loc in locations {
            guard loc.horizontalAccuracy >= 0 else { continue } // kCLLocationAccuracyInvalid
            let fixMs = Int64(loc.timestamp.timeIntervalSince1970 * 1000)
            // TIME-based sampling GATE (see enableGps): drops fixes before the interval
            guard fixMs > 0, fixMs - lastAcceptedFixMs >= samplingIntervalMs else { continue }
            lastAcceptedFixMs = fixMs
            let speedKmh: Double? = loc.speed >= 0 ? Double(loc.speed) * 3.6 : nil // <0 = invalid
            let point = TelemetryPoint(
                lat: loc.coordinate.latitude,
                lon: loc.coordinate.longitude,
                speedKmh: speedKmh,
                batteryLevel: lastBatteryLevel.map { Double($0) },
                accuracyM: loc.horizontalAccuracy,
                state: stateName(policy.state),
                capturedAt: fixMs // fix epoch ms
            )
            store.add(point)
            accepted += 1
        }
        guard accepted > 0 else { return }
        log("+\(accepted) point(s) [\(stateName(policy.state))]") // no coordinates — LGPD
        // LIVE is the only config with immediateUpload (TRACKING_CONFIGS) — upload per point
        if policy.state == TrackingState.LIVE {
            triggerUpload(reason: "live_immediate")
        } else {
            publish()
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        log("GPS error: \(error.localizedDescription)")
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            if pendingShiftAfterPermission {
                pendingShiftAfterPermission = false
                beginShift()
            }
            if manager.authorizationStatus == .authorizedWhenInUse {
                // Staged upgrade: background geofence and shift tracking
                // require Always; iOS only shows the 2nd prompt after real use.
                locationManager.requestAlwaysAuthorization()
            }
        case .denied, .restricted:
            pendingShiftAfterPermission = false
            log("location permission DENIED — shift not started")
        default:
            break // .notDetermined: waiting for the prompt
        }
    }

    // MARK: geofences (stop arrival without polling — §5 rule 3)

    private func armGeofences() {
        guard hasLocationPermission() else {
            log("geofences NOT armed — no location permission")
            return
        }
        // Clear geofences from previous runs (idempotent).
        locationManager.monitoredRegions.forEach { locationManager.stopMonitoring(for: $0) }
        for (i, coord) in MOCK_CRAVINHOS_COORDS.enumerated() {
            let region = CLCircularRegion(
                center: coord,
                radius: Constants.geofenceRadiusM,
                identifier: "stop-\(i + 1)"
            )
            region.notifyOnEntry = true
            region.notifyOnExit = true
            // Arming ALREADY INSIDE the region does not fire a false "arrived"
            // (only crossing the boundary fires) — same effect as Android setInitialTrigger(0).
            locationManager.startMonitoring(for: region)
        }
        log("geofences armed: \(MOCK_CRAVINHOS_COORDS.count) stops (\(Int(Constants.geofenceRadiusM))m)")
    }

    func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        guard shiftActive, region.identifier.hasPrefix("stop-") else { return }
        log("geofence[\(region.identifier)] → arrived")
        applyIfShiftActive("ArrivedAtStop(geofence)") { eventArrivedAtStop() }
    }

    func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        guard shiftActive, region.identifier.hasPrefix("stop-") else { return }
        log("geofence[\(region.identifier)] → departed")
        applyIfShiftActive("DepartedStop(geofence)") { eventDepartedStop() }
    }

    func locationManager(_ manager: CLLocationManager, monitoringDidFailFor region: CLRegion?, withError error: Error) {
        log("geofence[\(region?.identifier ?? "?")] FAILED: \(error.localizedDescription)")
    }

    // MARK: activity recognition (~free accelerometer decides whether GPS turns on — §5 rule 1)

    private func startMotion() {
        guard CMMotionActivityManager.isActivityAvailable() else {
            // Simulator has no motion — debug buttons cover the state.
            log("motion activity UNAVAILABLE (simulator?) — motion not detected; use debug buttons")
            return
        }
        switch CMMotionActivityManager.authorizationStatus() {
        case .denied, .restricted:
            log("motion activity NO permission — motion not detected (GPS via debug/geofence only)")
            return
        default:
            break // .notDetermined: first startActivityUpdates triggers the prompt
        }
        motionManager.startActivityUpdates(to: .main) { [weak self] activity in
            self?.handleActivity(activity)
        }
    }

    /// Translates CMMotionActivity → MotionDetected — same rule as
    /// ActivityReceiver.kt: automotive/cycling/walking/running = moving;
    /// stationary only becomes PROLONGED "stopped" (2 readings ~30s), to avoid
    /// killing GPS at a traffic light.
    private func handleActivity(_ activity: CMMotionActivity?) {
        guard let a = activity else { return }
        let moving: Bool?
        if a.automotive || a.cycling || a.walking || a.running {
            consecutiveStationaryCount = 0
            moving = true
        } else if a.stationary {
            // Android used confidence >= 75/100 ≈ medium+; low is still jitter
            if a.confidence == .medium || a.confidence == .high {
                consecutiveStationaryCount += 1
                if consecutiveStationaryCount >= Constants.consecutiveStoppedReadings {
                    consecutiveStationaryCount = 0
                    moving = false
                } else {
                    moving = nil // stationary not yet confirmed
                }
            } else {
                moving = nil
            }
        } else {
            moving = nil // unknown: keep current state
        }
        guard let m = moving else { return }
        applyIfShiftActive("MotionDetected(\(m))") { eventMotionDetected(moving: m) }
    }

    // MARK: battery (no polling — UIDevice notifications)

    private func observeBattery() {
        UIDevice.current.isBatteryMonitoringEnabled = true
        // batteryLevelDidChange fires at ~5%; batteryStateDidChange on plug —
        // 1% deduplication (like Android) is in readBattery.
        batteryObservers = [
            NotificationCenter.default.addObserver(
                forName: UIDevice.batteryLevelDidChangeNotification, object: nil, queue: .main
            ) { [weak self] _ in self?.readBattery() },
            NotificationCenter.default.addObserver(
                forName: UIDevice.batteryStateDidChangeNotification, object: nil, queue: .main
            ) { [weak self] _ in self?.readBattery() },
        ]
    }

    private func readBattery() {
        let level = UIDevice.current.batteryLevel // 0..1; -1 = unknown (simulator)
        guard level >= 0 else { return }
        let pct = Int((level * 100).rounded())
        guard pct != lastBatteryPct else { return } // only 1% changes count (avoid noise)
        lastBatteryPct = pct
        lastBatteryLevel = level
        applyIfShiftActive("BatteryLevel(\(pct)%)") { eventBatteryLevel(level: level) }
    }

    // MARK: batch upload (never one request per point — §5 rule 4)

    private func startUploadLoop() {
        guard uploadTimer == nil else { return }
        let timer = Timer(timeInterval: Constants.uploadIntervalS, repeats: true) { [weak self] _ in
            self?.triggerUpload(reason: "3min_window")
        }
        RunLoop.main.add(timer, forMode: .common) // .common: does not pause during scroll/UI
        uploadTimer = timer
    }

    private func triggerUpload(reason: String) {
        if uploadInFlight {
            // Command arrived while upload is in flight (transition + window): flag and
            // retry on completion — matches Android mutex semantics.
            uploadPending = true
            return
        }
        let batch = store.peek(Constants.batchSize)
        guard !batch.isEmpty else { publish(); return }

        uploadInFlight = true
        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let self else { return }
            // Kotlin suspend fun → Swift completion handler. Manual timeout
            // (semaphore on utility queue, never on main) mirroring Android's
            // withTimeoutOrNull(15s) — Ktor/Darwin has no per-call timeout here.
            let semaphore = DispatchSemaphore(value: 0)
            var ok = false
            self.api.uploadTelemetry(
                courierId: Constants.mockCourierId,
                routeId: nil,
                points: batch
            ) { success, error in
                ok = success && error == nil
                semaphore.signal()
            }
            let timedOut = semaphore.wait(timeout: .now() + Constants.uploadTimeoutS) == .timedOut
            DispatchQueue.main.async {
                defer {
                    self.uploadInFlight = false
                    if self.uploadPending { // queued command existed — retry
                        self.uploadPending = false
                        self.triggerUpload(reason: "pending_retry")
                    }
                }
                if timedOut {
                    self.log("upload[\(reason)] timed out — queue preserved")
                } else if ok {
                    self.store.ack(batch.count) // ACK: only removed from queue now
                    self.log("upload[\(reason)]: \(batch.count) point(s) uploaded")
                } else {
                    self.log("upload[\(reason)] FAILED — \(batch.count) point(s) remain in queue")
                }
                self.publish()
            }
        }
    }

    // MARK: UI publishing and log

    private func publish() {
        let uiState = mapState(policy.state)
        ui = TrackingUiState(
            shiftActive: shiftActive,
            state: uiState,
            configDescription: configDescription(uiState),
            pointsInQueue: store.count,
            battery: lastBatteryLevel,
            inReserve: policy.inReserve,
            liveUntilMs: policy.liveUntilMs,
            log: ui.log
        )
    }

    /// Prepends a line to the log (no coordinates — LGPD §5).
    private func log(_ line: String) {
        assert(Thread.isMainThread)
        let time = Self.timeFormatter.string(from: Date())
        ui.log = Array((["\(time)  \(line)"] + ui.log).prefix(Constants.logMaxLines))
    }

    // MARK: shared→Swift MAP (event construction and names)
    //
    // ONLY place in the app that instantiates types from the `shared` framework —
    // if the generated spelling on Mac differs (e.g., `shared` vs `init`, parameter
    // label), adjust ONLY here. Assumptions (Kotlin 2.1, cocoapods plugin):
    //   · sealed interface → subclasses with the same name (TrackingEventShiftStarted…)
    //   · data object → singleton instance `shared` (e.g., TrackingEventShiftStarted.shared)
    //   · data class → init with all args (default args are NOT included in init)
    //   · Kotlin enum → class with static instances (TrackingState.STOPPED), == via isEqual

    private func eventShiftStarted() -> TrackingEvent { TrackingEventShiftStarted.shared }
    private func eventShiftEnded() -> TrackingEvent { TrackingEventShiftEnded.shared }
    private func eventMotionDetected(moving: Bool) -> TrackingEvent { TrackingEventMotionDetected(moving: moving) }
    private func eventArrivedAtStop() -> TrackingEvent { TrackingEventArrivedAtStop.shared }
    private func eventDepartedStop() -> TrackingEvent { TrackingEventDepartedStop.shared }
    private func eventLiveRequested(ttlMs: Int64) -> TrackingEvent { TrackingEventLiveRequested(ttlMs: ttlMs) }
    private func eventLiveExpired() -> TrackingEvent { TrackingEventLiveExpired.shared }
    private func eventBatteryLevel(level: Float) -> TrackingEvent { TrackingEventBatteryLevel(level: level) }

    private func mapState(_ s: TrackingState) -> UiTrackingState {
        if s == TrackingState.STOPPED { return .stopped }
        if s == TrackingState.MOVING { return .moving }
        if s == TrackingState.LIVE { return .live }
        return .reserve
    }

    private func stateName(_ s: TrackingState) -> String {
        switch mapState(s) {
        case .stopped: return "STOPPED"
        case .moving: return "MOVING"
        case .live: return "LIVE"
        case .reserve: return "RESERVE"
        }
    }

    /// Mirror of TRACKING_CONFIGS (display only). We don't read the Kotlin map
    /// from here (KotlinDictionary in Swift is brittle); actual behavior (rates,
    /// immediate upload) still comes from the policy — if config changes in Kotlin,
    /// update these strings.
    private func configDescription(_ s: UiTrackingState) -> String {
        switch s {
        case .stopped: return "GPS off · geofence handles arrival"
        case .moving: return "GPS on · 1 point/20s · BALANCED"
        case .live: return "GPS on · 1 point/5s · HIGH · immediate upload"
        case .reserve: return "GPS on · 1 point/60s · BALANCED"
        }
    }

    // MARK: helpers

    private func nowMs() -> Int64 {
        Int64(Date().timeIntervalSince1970 * 1000)
    }

    private static let timeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        return f
    }()
}
