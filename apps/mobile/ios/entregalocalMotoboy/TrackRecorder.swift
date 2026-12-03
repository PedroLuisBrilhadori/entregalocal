import CoreLocation
import Foundation
import UIKit

// Track recorder (rotas/ PoC — map regional bus lines).
//
// DIFFERENT PURPOSE from shift tracking: TrackingService tracks DELIVERIES
// using TrackingPolicy (battery is tier-0 requirement). This recorder is for
// track COLLECTION (phase 1 of rotas/): a ~40-50 min bus trip, recording
// geometry accurate enough for route tracing + stop detection in the Python
// pipeline (`rotas/scripts/ingestar_track.py`). Because usage is short and
// explicit, GPS stays on Best during recording — no policy in between.
//
// Pipeline convention (rotas/docs/protocolo-coleta.md):
//   YYYY-MM-DD_linha_sentido[_via].gpx  →  e.g. 2026-11-23_cravinhos_ida_B.gpx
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

struct PontoGravado {
    let lat: Double
    let lon: Double
    let ele: Double?
    let t: Date
}

// MARK: - trip configuration (used in filename)

struct ConfigCorrida: Equatable {
    var linha: String = "cravinhos"   // cravinhos | jardinopolis
    var sentido: String = "ida"       // ida | volta
    var via: String = ""              // "" | A | B (cravinhos only)

    var nomeArquivo: String {
        let df = DateFormatter()
        df.dateFormat = "yyyy-MM-dd"
        var n = "\(df.string(from: Date()))_\(linha)_\(sentido)"
        if !via.isEmpty { n += "_\(via)" }
        return n + ".gpx"
    }
}

// MARK: - state published for UI

struct RecorderUiState {
    var gravando = false
    var config = ConfigCorrida()
    var pontos: Int = 0
    var distanciaM: Double = 0
    var iniciadoEm: Date?
    /// last recorded GPX (when stopped) — for export/discard in UI
    var ultimoArquivo: URL?
    /// feedback from the last parar() ("GPX saved: ..." / "Trip too short — discarded")
    var aviso: String?
}

// MARK: - recorder

final class TrackRecorder: NSObject, ObservableObject, CLLocationManagerDelegate {

    @Published private(set) var ui = RecorderUiState()

    private let locationManager = CLLocationManager()
    private var pontos: [PontoGravado] = []
    private var distanciaM: Double = 0

    private enum Constantes {
        /// accuracy filter (protocol: 15 m in GPS Logger; 30 m is tolerant for
        /// boarding under awnings) — worse than this, drop the fix
        static let acuraciaMaxM: CLLocationAccuracy = 30
        static let filtroDistanciaM: CLLocationDistance = 5
    }

    override init() {
        super.init()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyBest
        locationManager.distanceFilter = Constantes.filtroDistanciaM
        locationManager.activityType = .automotiveNavigation
        locationManager.pausesLocationUpdatesAutomatically = true
    }

    // MARK: record/stop lifecycle

    func iniciar() {
        guard !ui.gravando else { return }
        ui.aviso = nil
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
        pontos = []
        distanciaM = 0
        ui.pontos = 0
        ui.distanciaM = 0
        ui.iniciadoEm = Date()
        ui.ultimoArquivo = nil
        ui.gravando = true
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
    func parar() -> URL? {
        guard ui.gravando else { return nil }
        locationManager.stopUpdatingLocation()
        locationManager.allowsBackgroundLocationUpdates = false
        UIApplication.shared.isIdleTimerDisabled = false
        ui.gravando = false
        guard pontos.count >= 10 else {
            pontos = []
            ui.iniciadoEm = nil
            ui.aviso = "Trip too short (\(ui.pontos) points) — discarded"
            ui.pontos = 0
            ui.distanciaM = 0
            return nil // discardable trip — do not even create a file
        }
        let url = escreverGpx()
        ui.ultimoArquivo = url
        ui.aviso = url.map { "GPX saved: \($0.lastPathComponent)" }
        return url
    }

    /// Discards the last recorded GPX (LGPD: explicit exit).
    func descartarUltimo() {
        if let url = ui.ultimoArquivo {
            try? FileManager.default.removeItem(at: url)
        }
        ui.ultimoArquivo = nil
    }

    func atualizarConfig(_ nova: ConfigCorrida) {
        guard !ui.gravando else { return } // filename freezes on start
        ui.config = nova
    }

    var duracaoS: TimeInterval {
        guard let ini = ui.iniciadoEm else { return 0 }
        return Date().timeIntervalSince(ini)
    }

    // MARK: CLLocationManagerDelegate

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard ui.gravando else { return }
        for fix in locations {
            guard fix.horizontalAccuracy >= 0,
                  fix.horizontalAccuracy <= Constantes.acuraciaMaxM else { continue }
            let ponto = PontoGravado(lat: fix.coordinate.latitude,
                                     lon: fix.coordinate.longitude,
                                     ele: fix.verticalAccuracy >= 0 ? fix.altitude : nil,
                                     t: fix.timestamp)
            if let ultimo = pontos.last {
                distanciaM += Self.haversine(ultimo, ponto)
            }
            pontos.append(ponto)
        }
        // single publish per batch (didUpdate can deliver multiple fixes)
        ui.pontos = pontos.count
        ui.distanciaM = distanciaM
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

    private func escreverGpx() -> URL? {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        var url = dir.appendingPathComponent(ui.config.nomeArquivo)
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            let base = (ui.config.nomeArquivo as NSString).deletingPathExtension
            url = dir.appendingPathComponent("\(base)_\(n).gpx")
            n += 1
        }
        let iso = ISO8601DateFormatter()
        var xml = """
        <?xml version="1.0" encoding="UTF-8"?>
        <gpx version="1.1" creator="entregalocal-trackrecorder" xmlns="http://www.topografix.com/GPX/1/1">
        <trk><name>\(ui.config.nomeArquivo)</name><trkseg>

        """
        for p in pontos {
            var linha = String(format: "<trkpt lat=\"%.6f\" lon=\"%.6f\"", p.lat, p.lon)
            if let ele = p.ele {
                linha += String(format: "><ele>%.1f</ele>", ele)
            } else {
                linha += ">"
            }
            linha += "<time>\(iso.string(from: p.t))</time></trkpt>"
            xml += linha + "\n"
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

    static func haversine(_ a: PontoGravado, _ b: PontoGravado) -> Double {
        let r = 6_371_000.0
        let la1 = a.lat * .pi / 180, la2 = b.lat * .pi / 180
        let dLa = (b.lat - a.lat) * .pi / 180
        let dLo = (b.lon - a.lon) * .pi / 180
        let h = sin(dLa / 2) * sin(dLa / 2) + cos(la1) * cos(la2) * sin(dLo / 2) * sin(dLo / 2)
        return 2 * r * asin(sqrt(h))
    }
}
