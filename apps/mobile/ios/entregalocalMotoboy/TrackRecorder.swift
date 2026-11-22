import CoreLocation
import Foundation
import UIKit

// Gravador de trajeto (PoC rotas/ — mapear as linhas de ônibus da região).
//
// PROPÓSITO DIFERENTE da jornada: o TrackingService rastreia ENTREGAS com a
// TrackingPolicy (bateria é requisito nível 0). Este gravador existe para a
// COLETA de traçados (fase 1 de rotas/): uma corrida de ônibus, ~40-50 min,
// registrando geometria boa o suficiente para traçado + detecção de paradas
// no pipeline Python (`rotas/scripts/ingestar_track.py`). Por ser uso curto
// e explícito, aqui o GPS fica Best durante a gravação — sem policy no meio.
//
// Convenção do pipeline (rotas/docs/protocolo-coleta.md):
//   AAAA-MM-DD_linha_sentido[_via].gpx  →  ex.: 2026-11-23_cravinhos_ida_B.gpx
//
// Bateria/comportamento:
//  - distanceFilter 5 m: ônibus parado não gera callback (gap temporal é o
//    sinal de parada — o pipeline detecta por dwell OU gap);
//  - pausesLocationUpdatesAutomatically ligado: pausa longa economiza GPS;
//  - allowsBackgroundLocationUpdates só com autorização Always (senão o iOS
//    derruba o app) — com ela, dá pra travar o tela durante a corrida;
//  - showsBackgroundLocationIndicator: barra azul honesta (LGPD — fica
//    visível que o aparelho está gravando);
//  - tela acordada durante a gravação (idle timer off) — desliga ao parar.
//
// LGPD: o track é dado pessoal de localização. Fica no sandbox do app até a
// pessoa EXPORTAR (share) ou DESCARTAR — nada sai do aparelho sozinho.

// MARK: - ponto gravado

struct PontoGravado {
    let lat: Double
    let lon: Double
    let ele: Double?
    let t: Date
}

// MARK: - configuração da corrida (entra no nome do arquivo)

struct ConfigCorrida: Equatable {
    var linha: String = "cravinhos"   // cravinhos | jardinopolis
    var sentido: String = "ida"       // ida | volta
    var via: String = ""              // "" | A | B (só cravinhos)

    var nomeArquivo: String {
        let df = DateFormatter()
        df.dateFormat = "yyyy-MM-dd"
        var n = "\(df.string(from: Date()))_\(linha)_\(sentido)"
        if !via.isEmpty { n += "_\(via)" }
        return n + ".gpx"
    }
}

// MARK: - estado publicado p/ UI

struct RecorderUiState {
    var gravando = false
    var config = ConfigCorrida()
    var pontos: Int = 0
    var distanciaM: Double = 0
    var iniciadoEm: Date?
    /// último GPX gravado (parado) — para exportar/descartar na UI
    var ultimoArquivo: URL?
    /// feedback do último parar() ("salvo em ..." / "curta demais — descartada")
    var aviso: String?
}

// MARK: - gravador

final class TrackRecorder: NSObject, ObservableObject, CLLocationManagerDelegate {

    @Published private(set) var ui = RecorderUiState()

    private let locationManager = CLLocationManager()
    private var pontos: [PontoGravado] = []
    private var distanciaM: Double = 0

    private enum Constantes {
        /// filtro de acurácia (protocolo: 15 m no GPS Logger; 30 é tolerante
        /// p/ embarque sob marquise) — pior que isso, descarta o fix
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

    // MARK: ciclo gravar/parar

    func iniciar() {
        guard !ui.gravando else { return }
        ui.aviso = nil
        // autorização: Always libera gravação com tela travada; WhenInUse
        // ainda serve com o app aberto (PoC em campo aceita os dois)
        let auth = locationManager.authorizationStatus
        switch auth {
        case .notDetermined:
            locationManager.requestAlwaysAuthorization()
            return // o delegate chama didFinish com a resposta; usuário re-toca Iniciar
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
            // background real (tela travada) exige Always + bg mode location
            locationManager.allowsBackgroundLocationUpdates = true
            locationManager.showsBackgroundLocationIndicator = true
        }
        UIApplication.shared.isIdleTimerDisabled = true
        locationManager.startUpdatingLocation()
    }

    /// Para e grava o GPX; devolve a URL do arquivo (nil se vazio demais).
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
            ui.aviso = "Corrida curta demais (\(ui.pontos) pontos) — descartada"
            ui.pontos = 0
            ui.distanciaM = 0
            return nil // corrida descartável — nem arquivo cria
        }
        let url = escreverGpx()
        ui.ultimoArquivo = url
        ui.aviso = url.map { "GPX salvo: \($0.lastPathComponent)" }
        return url
    }

    /// Descarta o último GPX gravado (LGPD: saída explícita).
    func descartarUltimo() {
        if let url = ui.ultimoArquivo {
            try? FileManager.default.removeItem(at: url)
        }
        ui.ultimoArquivo = nil
    }

    func atualizarConfig(_ nova: ConfigCorrida) {
        guard !ui.gravando else { return } // nome do arquivo congela ao iniciar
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
        // publicação única por lote (didUpdate pode entregar vários fixes)
        ui.pontos = pontos.count
        ui.distanciaM = distanciaM
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // GPS temporariamente indisponível (túnel? indoor?) — mantém gravando;
        // o gap entra no track e o pipeline trata como sinal de parada/pausa.
        NSLog("[TrackRecorder] CLLocationManager falhou: \(error.localizedDescription)")
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        // resposta do requestAlwaysAuthorization — nada a fazer aqui; a pessoa
        // re-toca "Iniciar" (fluxo explícito da PoC)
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
            NSLog("[TrackRecorder] falha ao gravar GPX: \(error.localizedDescription)")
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
