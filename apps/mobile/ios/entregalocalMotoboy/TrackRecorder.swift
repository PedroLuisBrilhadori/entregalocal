import CoreLocation
import Foundation
import UIKit

// Track recorder (routes/ PoC — map regional bus lines).
//
// DIFFERENT PURPOSE from shift tracking: TrackingService tracks DELIVERIES
// using TrackingPolicy (battery is tier-0 requirement). This recorder is for
// track COLLECTION (phase 1 of routes/): a ~40-50 min bus trip, recording
// geometry accurate enough for route tracing + stop detection in the Python
// pipeline (`routes/scripts/ingest_track.py`). Because usage is short and
// explicit, GPS stays on Best during recording — no policy in between.
//
// Pipeline convention (routes/docs/collection-protocol.md):
//   YYYY-MM-DD_line_direction[_via].gpx  →  e.g. 2026-11-23_cravinhos_outbound_B.gpx
//
// Battery/behavior:
//  - distanceFilter 5 m: stopped bus emits no callbacks (time gap is the stop
//    signal — the pipeline detects stops by dwell OR gap);
//  - pausesLocationUpdatesAutomatically enabled: long pauses save GPS power;
//  - allowsBackgroundLocationUpdates only with Always authorization (otherwise
//    iOS kills the app) — with Always, the screen can be locked during the trip;
//  - showsBackgroundLocationIndicator: honest blue bar (LGPD — makes it visible
//    that the device is recording);
//  - screen stays awake during recording (idle timer off) — re-enabled on stop.
//
// LGPD: the track is personal location data. It stays in the app sandbox until
// the user EXPORTS (share) or DISCARDS it — nothing leaves the device on its own.

// MARK: - recorded point

struct RecordedPoint {
    let lat: Double
    let lon: Double
    let ele: Double?
    let t: Date
}

// MARK: - trip configuration (used in filename)

struct TripConfig: Equatable {
    var line: String = "cravinhos"      // cravinhos | jardinopolis
    var direction: String = "outbound"  // outbound | inbound
    var via: String = ""                // "" | A | B (cravinhos only)

    var filename: String {
        let df = DateFormatter()
        df.dateFormat = "yyyy-MM-dd"
        var n = "\(df.string(from: Date()))_\(line)_\(direction)"
        if !via.isEmpty { n += "_\(via)" }
        return n + ".gpx"
    }
}

// MARK: - state published for UI

struct RecorderUiState {
    var recording = false
    var config = TripConfig()
    var points: Int = 0
    var distanceM: Double = 0
    var startedAt: Date?
    /// last recorded GPX (when stopped) — for export/discard in UI
    var lastFile: URL?
    /// feedback from the last stop() ("GPX saved: ..." / "Trip too short — discarded")
    var notice: String?
}

// MARK: - recorder

final class TrackRecorder: NSObject, ObservableObject, CLLocationManagerDelegate {

    @Published private(set) var ui = RecorderUiState()

    private let locationManager = CLLocationManager()
    private var recordedPoints: [RecordedPoint] = []
    private var distanceM: Double = 0

    private enum Constants {
        /// accuracy filter (protocol: 15 m in GPS Logger; 30 m is tolerant for
        /// boarding under awnings) — worse than this, drop the fix
        static let maxAccuracyM: CLLocationAccuracy = 30
        static let distanceFilterM: CLLocationDistance = 5
    }

    override init() {
        super.init()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyBest
        locationManager.distanceFilter = Constants.distanceFilterM
        locationManager.activityType = .automotiveNavigation
        locationManager.pausesLocationUpdatesAutomatically = true
    }

    // MARK: record/stop lifecycle

    func start() {
        guard !ui.recording else { return }
        ui.notice = nil
        // authorization: Always enables recording with locked screen; WhenInUse
        // still works with the app open (field PoC accepts both)
        let auth = locationManager.authorizationStatus
        switch auth {
        case .notDetermined:
            locationManager.requestAlwaysAuthorization()
            return // delegate receives the answer; user taps Start again
        case .denied, .restricted:
            return
        default:
            break
        }
        recordedPoints = []
        distanceM = 0
        ui.points = 0
        ui.distanceM = 0
        ui.startedAt = Date()
        ui.lastFile = nil
        ui.recording = true
        if auth == .authorizedAlways {
            // real background (locked screen) requires Always + bg mode location
            locationManager.allowsBackgroundLocationUpdates = true
            locationManager.showsBackgroundLocationIndicator = true
        }
        UIApplication.shared.isIdleTimerDisabled = true
        locationManager.startUpdatingLocation()
    }

    /// Stops and writes the GPX; returns the file URL (nil if too short/empty).
    @discardableResult
    func stop() -> URL? {
        guard ui.recording else { return nil }
        locationManager.stopUpdatingLocation()
        locationManager.allowsBackgroundLocationUpdates = false
        UIApplication.shared.isIdleTimerDisabled = false
        ui.recording = false
        guard recordedPoints.count >= 10 else {
            recordedPoints = []
            ui.startedAt = nil
            ui.notice = "Trip too short (\(ui.points) points) — discarded"
            ui.points = 0
            ui.distanceM = 0
            return nil // discardable trip — do not even create a file
        }
        let url = writeGpx()
        ui.lastFile = url
        ui.notice = url.map { "GPX saved: \($0.lastPathComponent)" }
        return url
    }

    /// Discards the last recorded GPX (LGPD: explicit exit).
    func discardLast() {
        if let url = ui.lastFile {
            try? FileManager.default.removeItem(at: url)
        }
        ui.lastFile = nil
    }

    func updateConfig(_ next: TripConfig) {
        guard !ui.recording else { return } // filename freezes on start
        ui.config = next
    }

    var durationS: TimeInterval {
        guard let start = ui.startedAt else { return 0 }
        return Date().timeIntervalSince(start)
    }

    // MARK: CLLocationManagerDelegate

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard ui.recording else { return }
        for fix in locations {
            guard fix.horizontalAccuracy >= 0,
                  fix.horizontalAccuracy <= Constants.maxAccuracyM else { continue }
            let point = RecordedPoint(lat: fix.coordinate.latitude,
                                      lon: fix.coordinate.longitude,
                                      ele: fix.verticalAccuracy >= 0 ? fix.altitude : nil,
                                      t: fix.timestamp)
            if let last = recordedPoints.last {
                distanceM += Self.haversine(last, point)
            }
            recordedPoints.append(point)
        }
        // single publish per batch (didUpdate can deliver multiple fixes)
        ui.points = recordedPoints.count
        ui.distanceM = distanceM
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // GPS temporarily unavailable (tunnel? indoor?) — keep recording;
        // the gap enters the track and the pipeline treats it as a stop/pause signal.
        NSLog("[TrackRecorder] CLLocationManager failed: \(error.localizedDescription)")
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        // response to requestAlwaysAuthorization — nothing to do here; the user
        // taps "Start" again (explicit PoC flow)
    }

    // MARK: GPX

    private func writeGpx() -> URL? {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        var url = dir.appendingPathComponent(ui.config.filename)
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            let base = (ui.config.filename as NSString).deletingPathExtension
            url = dir.appendingPathComponent("\(base)_\(n).gpx")
            n += 1
        }
        let iso = ISO8601DateFormatter()
        var xml = """
        <?xml version="1.0" encoding="UTF-8"?>
        <gpx version="1.1" creator="entregalocal-trackrecorder" xmlns="http://www.topografix.com/GPX/1/1">
        <trk><name>\(ui.config.filename)</name><trkseg>

        """
        for p in recordedPoints {
            var line = String(format: "<trkpt lat=\"%.6f\" lon=\"%.6f\"", p.lat, p.lon)
            if let ele = p.ele {
                line += String(format: "><ele>%.1f</ele>", ele)
            } else {
                line += ">"
            }
            line += "<time>\(iso.string(from: p.t))</time></trkpt>"
            xml += line + "\n"
        }
        xml += "</trkseg></trk></gpx>\n"
        do {
            try xml.write(to: url, atomically: true, encoding: .utf8)
            return url
        } catch {
            NSLog("[TrackRecorder] failed to write GPX: \(error.localizedDescription)")
            return nil
        }
    }

    // MARK: geo

    static func haversine(_ a: RecordedPoint, _ b: RecordedPoint) -> Double {
        let r = 6_371_000.0
        let la1 = a.lat * .pi / 180, la2 = b.lat * .pi / 180
        let dLa = (b.lat - a.lat) * .pi / 180
        let dLo = (b.lon - a.lon) * .pi / 180
        let h = sin(dLa / 2) * sin(dLa / 2) + cos(la1) * cos(la2) * sin(dLo / 2) * sin(dLo / 2)
        return 2 * r * asin(sqrt(h))
    }
}
