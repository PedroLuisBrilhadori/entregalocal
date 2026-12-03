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
// main). `aplicarEvento` asserts this to catch violations.
//
// BATTERY (non-negotiable rule, §5): no extra features — GPS is only enabled
// in states with config (EM_MOVIMENTO/AO_VIVO/RESERVA, decided by the policy);
// PARADO = stopUpdatingLocation + geofence (~free). Coarse desiredAccuracy
// (kCLLocationAccuracyHundredMeters) outside ao_vivo allows cell/Wi-Fi fixes,
// analogous to Fused BALANCED.

// MARK: - state published for UI (pure Swift — the View NEVER touches the framework)

enum EstadoTracking {
    case parado
    case emMovimento
    case aoVivo
    case reserva
}

struct TrackingUiState {
    var jornadaAtiva = false
    var estado: EstadoTracking = .parado
    var configDescricao = "GPS off · geofence handles arrival"
    var pontosNaFila = 0
    /// fraction 0..1 read from UIDevice; nil before first reading
    var bateria: Float?
    var emReserva = false
    /// ao_vivo TTL in epoch-ms (0 = no active ao_vivo)
    var aoVivoAteMs: Int64 = 0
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
    private enum Constantes {
        static let baseUrlDev = "http://localhost:3000"
        /// Mirror TrackingForegroundService.kt — keep both in sync.
        static let raioGeofenceM: CLLocationDistance = 100
        static let ttlPadraoAoVivoMs: Int64 = 90_000
        static let intervaloUploadS: TimeInterval = 3 * 60 // §5: 2–5 min batch
        static let tamanhoLote = 200
        static let timeoutUploadS: TimeInterval = 15
        /// TODO(login): real entregadorId (authentication)
        static let entregadorIdMock = "entregador-mock-1"
        /// Stationary requires 2 consecutive readings (~30s each) to become "stopped"
        /// — same anti-jitter rule as ActivityReceiver.kt
        static let leiturasParadoConsecutivas = 2
        static let logMaxLinhas = 40
    }

    // ---- internal state ----

    private var jornadaAtiva = false
    private var jornadaPendenteAposPermissao = false

    /// TIME-based sampling gate (see ligarGps): timestamp of the last accepted fix.
    private var ultimoPontoAceitoMs: Int64 = 0
    private var intervaloAmostragemMs: Int64 = 20_000

    private var ultimoNivelBateria: Float?
    private var ultimaBateriaPct = -1
    private var paradasSeguidasEstacionado = 0

    private var timerUpload: Timer?
    private var trabalhoTtl: DispatchWorkItem?
    private var observadoresBateria: [NSObjectProtocol] = []
    private var uploadEmVoo = false
    private var uploadPendente = false

    // MARK: init

    override init() {
        // Kotlin default args become overloads in the Obj-C header (Kotlin 2.1):
        // `ApiClient(baseUrl:client:)` with default `client` is not constructible in
        // Swift (Ktor HttpClient is impractical to instantiate here) — the
        // `initWithBaseUrl:` overload is the path. See README checklist on Mac.
        api = ApiClient(baseUrl: Constantes.baseUrlDev)
        super.init()
        locationManager.delegate = self // callbacks on main runloop (where the manager was created)
    }

    // MARK: public API for UI

    /// Start shift: handles staged permissions (WhenInUse first, upgrade to
    /// Always later — background tracking and geofences require Always; iOS
    /// shows the upgrade prompt after first use).
    func iniciarJornada() {
        switch locationManager.authorizationStatus {
        case .notDetermined:
            jornadaPendenteAposPermissao = true
            locationManager.requestAlwaysAuthorization()
        case .authorizedWhenInUse, .authorizedAlways:
            comecarJornadaDeFato()
        case .denied, .restricted:
            log("location permission DENIED — enable in Settings; shift not started")
        @unknown default:
            log("unknown permission status — shift not started")
        }
    }

    /// End shift: applies JornadaEncerrada (final EnviarBatch) and disarms
    /// GPS/geofence/motion/timers. Final upload remains in flight; failure = queue preserved.
    func encerrarJornada() {
        guard jornadaAtiva else { return }
        jornadaAtiva = false // before the event, same as Android
        aplicarEvento("JornadaEncerrada", eventoJornadaEncerrada())
        desarmarSensores()
        publicar()
    }

    // ---- forced events (debug) — real ones come from geofence/motion/battery ----
    // Only take effect while the shift is active (same guard as Android).

    func debugAoVivo90s() {
        aplicarSeJornada("AoVivoSolicitado(90s)") { eventoAoVivo(ttlMs: Constantes.ttlPadraoAoVivoMs) }
    }

    func debugChegouNaParada() {
        aplicarSeJornada("ChegouNaParada(debug)") { eventoChegouNaParada() }
    }

    func debugSaiuDaParada() {
        aplicarSeJornada("SaiuDaParada(debug)") { eventoSaiuDaParada() }
    }

    private func comecarJornadaDeFato() {
        guard !jornadaAtiva else { return } // Duplicate start: idempotent
        jornadaAtiva = true
        observarBateria()
        armarGeofences()
        iniciarMotion()
        iniciarLoopUpload()
        aplicarEvento("JornadaIniciada", eventoJornadaIniciada())
        lerBateria() // triggers NivelBateria right at start (battery reserve is tier 0)
    }

    /// Disables EVERYTHING that consumes battery; safe to call multiple times.
    private func desarmarSensores() {
        trabalhoTtl?.cancel()
        trabalhoTtl = nil
        timerUpload?.invalidate()
        timerUpload = nil
        locationManager.stopUpdatingLocation()
        locationManager.monitoredRegions.forEach { locationManager.stopMonitoring(for: $0) }
        motionManager.stopActivityUpdates()
        observadoresBateria.forEach(NotificationCenter.default.removeObserver)
        observadoresBateria = []
        UIDevice.current.isBatteryMonitoringEnabled = false
        ultimoPontoAceitoMs = 0
        paradasSeguidasEstacionado = 0
    }

    // MARK: policy execution (ALWAYS on main)

    /// Applies an event to the policy and executes the emitted commands.
    private func aplicarEvento(_ rotulo: String, _ evento: TrackingEvent) {
        assert(Thread.isMainThread, "policy requires single-actor: all onEvent calls on main thread")
        let comandos = policy.onEvent(event: evento, agoraMs: agoraMs())
        let acoes = comandos.map { descreverComando($0) }.joined(separator: ", ")
        log("\(rotulo) → \(acoes.isEmpty ? "no commands" : acoes)")
        comandos.forEach { executarComando($0) }
        reagendarTtlAoVivo()
        publicar()
    }

    private func aplicarSeJornada(_ rotulo: String, _ evento: () -> TrackingEvent) {
        guard jornadaAtiva else {
            log("\(rotulo) ignored — shift is not active")
            return
        }
        aplicarEvento(rotulo, evento())
    }

    private func executarComando(_ comando: TrackingCommand) {
        // Kotlin sealed interface → Obj-C subclasses; dispatch by cast.
        if let ligar = comando as? TrackingCommandLigarGps {
            ligarGps(config: ligar.config)
        } else if comando is TrackingCommandDesligarGps {
            desligarGps()
        } else if let enviar = comando as? TrackingCommandEnviarBatch {
            dispararUpload(motivo: enviar.motivo)
        }
    }

    private func descreverComando(_ comando: TrackingCommand) -> String {
        if let ligar = comando as? TrackingCommandLigarGps {
            let extra = ligar.config.uploadImediato ? " · immediate upload" : ""
            return "LigarGps(\(ligar.config.timeIntervalS)s \(nomePrecisao(ligar.config.accuracy))\(extra))"
        }
        if comando is TrackingCommandDesligarGps { return "DesligarGps" }
        if let enviar = comando as? TrackingCommandEnviarBatch { return "EnviarBatch(\(enviar.motivo))" }
        return "command?"
    }

    private func nomePrecisao(_ p: GpsAccuracy) -> String {
        p == GpsAccuracy.HIGH ? "HIGH" : "BALANCED"
    }

    /// (Re)configures CLLocationManager at the state's rate. TIME-BASED SAMPLING
    /// STRATEGY (CLLocationManager has NO interval setting, unlike Android
    /// FusedLocation): we keep startUpdatingLocation() running and the gate in
    /// didUpdateLocations DROPS fixes arriving before the state interval
    /// (20s / 5s / 60s) — ultimoPontoAceitoMs. Battery savings come from
    /// desiredAccuracy: HundredMeters (≈BALANCED) lets hardware use cell/Wi-Fi;
    /// Best (≈HIGH) is only used in ao_vivo, which has a short TTL.
    private func ligarGps(config: TrackingConfig) {
        locationManager.stopUpdatingLocation() // reconfiguring without stopping = two rates running (battery!)
        guard temPermissaoLocalizacao() else {
            log("NO location permission — GPS not started (revoked mid-shift?)")
            return
        }
        locationManager.desiredAccuracy = config.accuracy == GpsAccuracy.HIGH
            ? kCLLocationAccuracyBest
            : kCLLocationAccuracyHundredMeters
        locationManager.distanceFilter = kCLDistanceFilterNone // gate is by time, not distance
        locationManager.activityType = .otherNavigation // motorcycle: navigation without highway-snap assumption
        locationManager.pausesLocationUpdatesAutomatically = false // policy handles pausing (PARADO)
        locationManager.allowsBackgroundLocationUpdates = true // requires UIBackgroundModes location (enabled)
        locationManager.showsBackgroundLocationIndicator = true // LGPD transparency: blue bar when in use
        intervaloAmostragemMs = config.timeIntervalS * 1_000
        ultimoPontoAceitoMs = 0 // new regime: accept first fix right away
        locationManager.startUpdatingLocation()
    }

    private func desligarGps() {
        locationManager.stopUpdatingLocation() // geofences keep monitoring
    }

    private func temPermissaoLocalizacao() -> Bool {
        switch locationManager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: return true
        default: return false
        }
    }

    /// Schedules/unschedules AoVivoExpirou firing according to policy.aoVivoAteMs.
    /// Policy revalidates the deadline on fire (extended renewal = no-op), so
    /// cancel+reschedule on every event is safe.
    private func reagendarTtlAoVivo() {
        trabalhoTtl?.cancel()
        let restanteMs = policy.aoVivoAteMs - agoraMs()
        guard restanteMs > 0 else { return }
        let item = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.aplicarSeJornada("AoVivoExpirou(timer)") { self.eventoAoVivoExpirou() }
        }
        trabalhoTtl = item
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(Int(restanteMs)), execute: item)
    }

    // MARK: CLLocationManagerDelegate — location fixes

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard jornadaAtiva else { return }
        var aceitos = 0
        for loc in locations {
            guard loc.horizontalAccuracy >= 0 else { continue } // kCLLocationAccuracyInvalid
            let fixMs = Int64(loc.timestamp.timeIntervalSince1970 * 1000)
            // TIME-based sampling GATE (see ligarGps): drops fixes before the interval
            guard fixMs > 0, fixMs - ultimoPontoAceitoMs >= intervaloAmostragemMs else { continue }
            ultimoPontoAceitoMs = fixMs
            let velocidadeKmh: Double? = loc.speed >= 0 ? Double(loc.speed) * 3.6 : nil // <0 = invalid
            let ponto = PontoTelemetria(
                lat: loc.coordinate.latitude,
                lon: loc.coordinate.longitude,
                velocidadeKmh: velocidadeKmh,
                nivelBateria: ultimoNivelBateria.map { Double($0) },
                precisaoM: loc.horizontalAccuracy,
                estado: nomeEstado(policy.estado),
                capturadoEm: fixMs // fix epoch ms
            )
            store.adicionar(ponto)
            aceitos += 1
        }
        guard aceitos > 0 else { return }
        log("+\(aceitos) point(s) [\(nomeEstado(policy.estado))]") // no coordinates — LGPD
        // AO_VIVO is the only config with uploadImediato (TRACKING_CONFIGS) — upload per point
        if policy.estado == TrackingState.AO_VIVO {
            dispararUpload(motivo: "live_immediate")
        } else {
            publicar()
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        log("GPS error: \(error.localizedDescription)")
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            if jornadaPendenteAposPermissao {
                jornadaPendenteAposPermissao = false
                comecarJornadaDeFato()
            }
            if manager.authorizationStatus == .authorizedWhenInUse {
                // Staged upgrade: background geofence and shift tracking
                // require Always; iOS only shows the 2nd prompt after real use.
                locationManager.requestAlwaysAuthorization()
            }
        case .denied, .restricted:
            jornadaPendenteAposPermissao = false
            log("location permission DENIED — shift not started")
        default:
            break // .notDetermined: waiting for the prompt
        }
    }

    // MARK: geofences (stop arrival without polling — §5 rule 3)

    private func armarGeofences() {
        guard temPermissaoLocalizacao() else {
            log("geofences NOT armed — no location permission")
            return
        }
        // Clear geofences from previous runs (idempotent).
        locationManager.monitoredRegions.forEach { locationManager.stopMonitoring(for: $0) }
        for (i, coord) in PARADAS_MOCK_CRAVINHOS.enumerated() {
            let regiao = CLCircularRegion(
                center: coord,
                radius: Constantes.raioGeofenceM,
                identifier: "parada-\(i + 1)"
            )
            regiao.notifyOnEntry = true
            regiao.notifyOnExit = true
            // Arming ALREADY INSIDE the region does not fire a false "arrived"
            // (only crossing the boundary fires) — same effect as Android setInitialTrigger(0).
            locationManager.startMonitoring(for: regiao)
        }
        log("geofences armed: \(PARADAS_MOCK_CRAVINHOS.count) stops (\(Int(Constantes.raioGeofenceM))m)")
    }

    func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        guard jornadaAtiva, region.identifier.hasPrefix("parada-") else { return }
        log("geofence[\(region.identifier)] → arrived")
        aplicarSeJornada("ChegouNaParada(geofence)") { eventoChegouNaParada() }
    }

    func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        guard jornadaAtiva, region.identifier.hasPrefix("parada-") else { return }
        log("geofence[\(region.identifier)] → departed")
        aplicarSeJornada("SaiuDaParada(geofence)") { eventoSaiuDaParada() }
    }

    func locationManager(_ manager: CLLocationManager, monitoringDidFailFor region: CLRegion?, withError error: Error) {
        log("geofence[\(region?.identifier ?? "?")] FAILED: \(error.localizedDescription)")
    }

    // MARK: activity recognition (~free accelerometer decides whether GPS turns on — §5 rule 1)

    private func iniciarMotion() {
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
            self?.receberAtividade(activity)
        }
    }

    /// Translates CMMotionActivity → MovimentoDetectado — same rule as
    /// ActivityReceiver.kt: automotive/cycling/walking/running = moving;
    /// stationary only becomes PROLONGED "stopped" (2 readings ~30s), to avoid
    /// killing GPS at a traffic light.
    private func receberAtividade(_ activity: CMMotionActivity?) {
        guard let a = activity else { return }
        let movendo: Bool?
        if a.automotive || a.cycling || a.walking || a.running {
            paradasSeguidasEstacionado = 0
            movendo = true
        } else if a.stationary {
            // Android used confidence >= 75/100 ≈ medium+; low is still jitter
            if a.confidence == .medium || a.confidence == .high {
                paradasSeguidasEstacionado += 1
                if paradasSeguidasEstacionado >= Constantes.leiturasParadoConsecutivas {
                    paradasSeguidasEstacionado = 0
                    movendo = false
                } else {
                    movendo = nil // stationary not yet confirmed
                }
            } else {
                movendo = nil
            }
        } else {
            movendo = nil // unknown: keep current state
        }
        guard let m = movendo else { return }
        aplicarSeJornada("MovimentoDetectado(\(m))") { eventoMovimentoDetectado(movendo: m) }
    }

    // MARK: battery (no polling — UIDevice notifications)

    private func observarBateria() {
        UIDevice.current.isBatteryMonitoringEnabled = true
        // batteryLevelDidChange fires at ~5%; batteryStateDidChange on plug —
        // 1% deduplication (like Android) is in lerBateria.
        observadoresBateria = [
            NotificationCenter.default.addObserver(
                forName: UIDevice.batteryLevelDidChangeNotification, object: nil, queue: .main
            ) { [weak self] _ in self?.lerBateria() },
            NotificationCenter.default.addObserver(
                forName: UIDevice.batteryStateDidChangeNotification, object: nil, queue: .main
            ) { [weak self] _ in self?.lerBateria() },
        ]
    }

    private func lerBateria() {
        let nivel = UIDevice.current.batteryLevel // 0..1; -1 = unknown (simulator)
        guard nivel >= 0 else { return }
        let pct = Int((nivel * 100).rounded())
        guard pct != ultimaBateriaPct else { return } // only 1% changes count (avoid noise)
        ultimaBateriaPct = pct
        ultimoNivelBateria = nivel
        aplicarSeJornada("NivelBateria(\(pct)%)") { eventoNivelBateria(nivel: nivel) }
    }

    // MARK: batch upload (never one request per point — §5 rule 4)

    private func iniciarLoopUpload() {
        guard timerUpload == nil else { return }
        let timer = Timer(timeInterval: Constantes.intervaloUploadS, repeats: true) { [weak self] _ in
            self?.dispararUpload(motivo: "3min_window")
        }
        RunLoop.main.add(timer, forMode: .common) // .common: does not pause during scroll/UI
        timerUpload = timer
    }

    private func dispararUpload(motivo: String) {
        if uploadEmVoo {
            // Command arrived while upload is in flight (transition + window): flag and
            // retry on completion — matches Android mutex semantics.
            uploadPendente = true
            return
        }
        let lote = store.espiar(Constantes.tamanhoLote)
        guard !lote.isEmpty else { publicar(); return }

        uploadEmVoo = true
        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let self else { return }
            // Kotlin suspend fun → Swift completion handler. Manual timeout
            // (semaphore on utility queue, never on main) mirroring Android's
            // withTimeoutOrNull(15s) — Ktor/Darwin has no per-call timeout here.
            let semaforo = DispatchSemaphore(value: 0)
            var ok = false
            self.api.uploadTelemetry(
                entregadorId: Constantes.entregadorIdMock,
                rotaId: nil,
                pontos: lote
            ) { sucesso, erro in
                ok = sucesso && erro == nil
                semaforo.signal()
            }
            let expirou = semaforo.wait(timeout: .now() + Constantes.timeoutUploadS) == .timedOut
            DispatchQueue.main.async {
                defer {
                    self.uploadEmVoo = false
                    if self.uploadPendente { // queued command existed — retry
                        self.uploadPendente = false
                        self.dispararUpload(motivo: "pending_retry")
                    }
                }
                if expirou {
                    self.log("upload[\(motivo)] timed out — queue preserved")
                } else if ok {
                    self.store.confirmar(lote.count) // ACK: only removed from queue now
                    self.log("upload[\(motivo)]: \(lote.count) point(s) uploaded")
                } else {
                    self.log("upload[\(motivo)] FAILED — \(lote.count) point(s) remain in queue")
                }
                self.publicar()
            }
        }
    }

    // MARK: UI publishing and log

    private func publicar() {
        let estado = mapearEstado(policy.estado)
        ui = TrackingUiState(
            jornadaAtiva: jornadaAtiva,
            estado: estado,
            configDescricao: descricaoConfig(estado),
            pontosNaFila: store.tamanho,
            bateria: ultimoNivelBateria,
            emReserva: policy.emReserva,
            aoVivoAteMs: policy.aoVivoAteMs,
            log: ui.log
        )
    }

    /// Prepends a line to the log (no coordinates — LGPD §5).
    private func log(_ linha: String) {
        assert(Thread.isMainThread)
        let hora = Self.formatoHora.string(from: Date())
        ui.log = Array((["\(hora)  \(linha)"] + ui.log).prefix(Constantes.logMaxLinhas))
    }

    // MARK: shared→Swift MAP (event construction and names)
    //
    // ONLY place in the app that instantiates types from the `shared` framework —
    // if the generated spelling on Mac differs (e.g., `shared` vs `init`, parameter
    // label), adjust ONLY here. Assumptions (Kotlin 2.1, cocoapods plugin):
    //   · sealed interface → subclasses with the same name (TrackingEventJornadaIniciada…)
    //   · data object → singleton instance `shared` (e.g., TrackingEventJornadaIniciada.shared)
    //   · data class → init with all args (default args are NOT included in init)
    //   · Kotlin enum → class with static instances (TrackingState.PARADO), == via isEqual

    private func eventoJornadaIniciada() -> TrackingEvent { TrackingEventJornadaIniciada.shared }
    private func eventoJornadaEncerrada() -> TrackingEvent { TrackingEventJornadaEncerrada.shared }
    private func eventoMovimentoDetectado(movendo: Bool) -> TrackingEvent { TrackingEventMovimentoDetectado(movendo: movendo) }
    private func eventoChegouNaParada() -> TrackingEvent { TrackingEventChegouNaParada.shared }
    private func eventoSaiuDaParada() -> TrackingEvent { TrackingEventSaiuDaParada.shared }
    private func eventoAoVivo(ttlMs: Int64) -> TrackingEvent { TrackingEventAoVivoSolicitado(ttlMs: ttlMs) }
    private func eventoAoVivoExpirou() -> TrackingEvent { TrackingEventAoVivoExpirou.shared }
    private func eventoNivelBateria(nivel: Float) -> TrackingEvent { TrackingEventNivelBateria(nivel: nivel) }

    private func mapearEstado(_ s: TrackingState) -> EstadoTracking {
        if s == TrackingState.PARADO { return .parado }
        if s == TrackingState.EM_MOVIMENTO { return .emMovimento }
        if s == TrackingState.AO_VIVO { return .aoVivo }
        return .reserva
    }

    private func nomeEstado(_ s: TrackingState) -> String {
        switch mapearEstado(s) {
        case .parado: return "PARADO"
        case .emMovimento: return "EM_MOVIMENTO"
        case .aoVivo: return "AO_VIVO"
        case .reserva: return "RESERVA"
        }
    }

    /// Mirror of TRACKING_CONFIGS (display only). We don't read the Kotlin map
    /// from here (KotlinDictionary in Swift is brittle); actual behavior (rates,
    /// immediate upload) still comes from the policy — if config changes in Kotlin,
    /// update these strings.
    private func descricaoConfig(_ e: EstadoTracking) -> String {
        switch e {
        case .parado: return "GPS off · geofence handles arrival"
        case .emMovimento: return "GPS on · 1 point/20s · BALANCED"
        case .aoVivo: return "GPS on · 1 point/5s · HIGH · immediate upload"
        case .reserva: return "GPS on · 1 point/60s · BALANCED"
        }
    }

    // MARK: helpers

    private func agoraMs() -> Int64 {
        Int64(Date().timeIntervalSince1970 * 1000)
    }

    private static let formatoHora: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        return f
    }()
}
