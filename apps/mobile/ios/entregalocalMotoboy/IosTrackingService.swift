import CoreLocation
import CoreMotion
import Foundation
import UIKit
import shared

// O CORAÇÃO NATIVO do iOS — espelho do `TrackingForegroundService.kt` Android.
// Toda decisão de taxa/estado fica na `TrackingPolicy` do shared (KMP, pura,
// testada em commonTest); este serviço só reporta eventos da plataforma e
// executa os comandos emitidos. Ele NUNCA contorna a policy (concepção §5).
//
// Contrato de threads da policy ("single actor"): TODOS os onEvent acontecem
// na main thread — delegate do CLLocationManager criado na main, updates do
// CMMotionActivity entregues em .main, notificações de bateria em .main,
// timers na main. Upload roda em fila utilitária (não toca a policy; resultados
// voltam p/ main). `aplicarEvento` tem assert para pegar desvio.
//
// BATERIA (regra inegociável, §5): nenhum recurso extra — o GPS só fica ligado
// nos estados com config (EM_MOVIMENTO/AO_VIVO/RESERVA, quem decide é a
// policy); PARADO = stopUpdatingLocation + geofence (~grátis). desiredAccuracy
// grossa (kCLLocationAccuracyHundredMeters) fora do ao_vivo permite fixes
// celular/wifi, análogo ao BALANCED do Fused.

// MARK: - estado publicado p/ UI (Swift puro — a View NUNCA toca o framework)

enum EstadoTracking {
    case parado
    case emMovimento
    case aoVivo
    case reserva
}

struct TrackingUiState {
    var jornadaAtiva = false
    var estado: EstadoTracking = .parado
    var configDescricao = "GPS desligado · geofence cuida da chegada"
    var pontosNaFila = 0
    /// fração 0..1 lida do UIDevice; nil antes da primeira leitura
    var bateria: Float?
    var emReserva = false
    /// TTL do ao_vivo em epoch-ms (0 = sem ao_vivo ativo)
    var aoVivoAteMs: Int64 = 0
    var log: [String] = []
}

// MARK: - serviço

final class TrackingService: NSObject, ObservableObject, CLLocationManagerDelegate {

    @Published private(set) var ui = TrackingUiState()

    // ---- fonte de verdade (shared KMP) e vizinhança ----

    private let policy = TrackingPolicy() // bateriaReserva default = 0.20 (BATTERY_RESERVE_THRESHOLD)
    private let store = TrackingStore()
    private let api: ApiClient
    private let locationManager = CLLocationManager()
    private let motionManager = CMMotionActivityManager()

    // TODO(config): baseUrl por ambiente — simulador compartilha a rede do Mac
    // (localhost chega no host); device físico usa o IP da rede.
    private enum Constantes {
        static let baseUrlDev = "http://localhost:3000"
        /// Espelham TrackingForegroundService.kt — manter os dois juntos.
        static let raioGeofenceM: CLLocationDistance = 100
        static let ttlPadraoAoVivoMs: Int64 = 90_000
        static let intervaloUploadS: TimeInterval = 3 * 60 // §5: batch 2–5 min
        static let tamanhoLote = 200
        static let timeoutUploadS: TimeInterval = 15
        /// TODO(login): entregadorId real (autenticação)
        static let entregadorIdMock = "entregador-mock-1"
        /// Stationary precisa de 2 leituras seguidas (~30 s cada) p/ virar "parou"
        /// — mesmo antisolavante do ActivityReceiver.kt
        static let leiturasParadoConsecutivas = 2
        static let logMaxLinhas = 40
    }

    // ---- estado interno ----

    private var jornadaAtiva = false
    private var jornadaPendenteAposPermissao = false

    /// Gate de amostragem por TEMPO (ver ligarGps): timestamp do último fix aceito.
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
        // Default args do Kotlin viram overloads no header Obj-C (Kotlin 2.1):
        // `ApiClient(baseUrl:client:)` com `client` default não é construível em
        // Swift (HttpClient do Ktor não é razoável instanciar daqui) — o overload
        // `initWithBaseUrl:` é o caminho. Ver checklist do README no Mac.
        api = ApiClient(baseUrl: Constantes.baseUrlDev)
        super.init()
        locationManager.delegate = self // callbacks na runloop da main (onde o manager nasceu)
    }

    // MARK: API pública para a UI

    /// Iniciar jornada: cuida da permissão em estágios (WhenInUse primeiro,
    /// upgrade Always depois — o rastreio em background e os geofences pedem
    /// Always; o iOS mostra o prompt de upgrade depois do primeiro uso).
    func iniciarJornada() {
        switch locationManager.authorizationStatus {
        case .notDetermined:
            jornadaPendenteAposPermissao = true
            locationManager.requestAlwaysAuthorization()
        case .authorizedWhenInUse, .authorizedAlways:
            comecarJornadaDeFato()
        case .denied, .restricted:
            log("permissão de localização NEGADA — habilite em Ajustes; jornada não iniciada")
        @unknown default:
            log("status de permissão desconhecido — jornada não iniciada")
        }
    }

    /// Encerra: aplica JornadaEncerrada (último EnviarBatch) e desarma
    /// GPS/geofence/motion/timers. O upload final segue em voo; falha = fila preservada.
    func encerrarJornada() {
        guard jornadaAtiva else { return }
        jornadaAtiva = false // antes do evento, como no Android
        aplicarEvento("JornadaEncerrada", eventoJornadaEncerrada())
        desarmarSensores()
        publicar()
    }

    // ---- eventos forçados (debug) — os reais vêm de geofence/motion/bateria ----
    // Só têm efeito com a jornada ativa (mesma guarda do Android).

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
        guard !jornadaAtiva else { return } // Iniciar duplicado: idempotente
        jornadaAtiva = true
        observarBateria()
        armarGeofences()
        iniciarMotion()
        iniciarLoopUpload()
        aplicarEvento("JornadaIniciada", eventoJornadaIniciada())
        lerBateria() // dispara NivelBateria já na largada (reserva de bateria é nível 0)
    }

    /// Desliga TUDO que gasta bateria; seguro chamar mais de uma vez.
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

    // MARK: execução da policy (SEMPRE na main)

    /// Aplica um evento na policy e executa os comandos emitidos.
    private func aplicarEvento(_ rotulo: String, _ evento: TrackingEvent) {
        assert(Thread.isMainThread, "policy exige single-actor: todos os onEvent na main")
        let comandos = policy.onEvent(event: evento, agoraMs: agoraMs())
        let acoes = comandos.map { descreverComando($0) }.joined(separator: ", ")
        log("\(rotulo) → \(acoes.isEmpty ? "nenhum comando" : acoes)")
        comandos.forEach { executarComando($0) }
        reagendarTtlAoVivo()
        publicar()
    }

    private func aplicarSeJornada(_ rotulo: String, _ evento: () -> TrackingEvent) {
        guard jornadaAtiva else {
            log("\(rotulo) ignorado — jornada não está ativa")
            return
        }
        aplicarEvento(rotulo, evento())
    }

    private func executarComando(_ comando: TrackingCommand) {
        // sealed interface Kotlin → subclasses Obj-C; despacho por cast.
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
            let extra = ligar.config.uploadImediato ? " · upload imediato" : ""
            return "LigarGps(\(ligar.config.timeIntervalS)s \(nomePrecisao(ligar.config.accuracy))\(extra))"
        }
        if comando is TrackingCommandDesligarGps { return "DesligarGps" }
        if let enviar = comando as? TrackingCommandEnviarBatch { return "EnviarBatch(\(enviar.motivo))" }
        return "comando?"
    }

    private func nomePrecisao(_ p: GpsAccuracy) -> String {
        p == GpsAccuracy.HIGH ? "HIGH" : "BALANCED"
    }

    /// (Re)configura o CLLocationManager na taxa do estado. ESTRATÉGIA DE
    /// AMOSTRAGEM POR TEMPO (o CLLocationManager NÃO tem intervalo, ao contrário
    /// do FusedLocation Android): mantemos startUpdatingLocation() ativo e o
    /// gate em didUpdateLocations DESCARTA fixes que chegam antes do intervalo
    /// do estado (20 s/5 s/60 s) — últimoPontoAceitoMs. A economia de bateria
    /// vem do desiredAccuracy: HundredMeters (≈BALANCED) deixa o hardware usar
    /// celular/wifi; Best (≈HIGH) só no ao_vivo, que dura TTL curto.
    private func ligarGps(config: TrackingConfig) {
        locationManager.stopUpdatingLocation() // reconfigurar sem parar = duas taxas rodando (bateria!)
        guard temPermissaoLocalizacao() else {
            log("SEM permissão de localização — GPS não ligado (revogada em voo?)")
            return
        }
        locationManager.desiredAccuracy = config.accuracy == GpsAccuracy.HIGH
            ? kCLLocationAccuracyBest
            : kCLLocationAccuracyHundredMeters
        locationManager.distanceFilter = kCLDistanceFilterNone // o gate é o tempo, não a distância
        locationManager.activityType = .otherNavigation // moto: navegação sem assume-rodovia
        locationManager.pausesLocationUpdatesAutomatically = false // a policy é quem pausa (PARADO)
        locationManager.allowsBackgroundLocationUpdates = true // exige UIBackgroundModes location (tem)
        locationManager.showsBackgroundLocationIndicator = true // transparência LGPD: barra azul quando em uso
        intervaloAmostragemMs = config.timeIntervalS * 1_000
        ultimoPontoAceitoMs = 0 // regime novo: aceita o primeiro fix logo
        locationManager.startUpdatingLocation()
    }

    private func desligarGps() {
        locationManager.stopUpdatingLocation() // geofences seguem monitorando
    }

    private func temPermissaoLocalizacao() -> Bool {
        switch locationManager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: return true
        default: return false
        }
    }

    /// Agenda/desagenda o disparo de AoVivoExpirou conforme policy.aoVivoAteMs.
    /// A policy revalida o prazo no disparo (renovação estendeu = no-op), então
    /// cancelar+reagendar a cada evento é seguro.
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

    // MARK: CLLocationManagerDelegate — fixes de localização

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard jornadaAtiva else { return }
        var aceitos = 0
        for loc in locations {
            guard loc.horizontalAccuracy >= 0 else { continue } // kCLLocationAccuracyInvalid
            let fixMs = Int64(loc.timestamp.timeIntervalSince1970 * 1000)
            // GATE de amostragem por tempo (ver ligarGps): descarta fix antes do intervalo
            guard fixMs > 0, fixMs - ultimoPontoAceitoMs >= intervaloAmostragemMs else { continue }
            ultimoPontoAceitoMs = fixMs
            let velocidadeKmh: Double? = loc.speed >= 0 ? Double(loc.speed) * 3.6 : nil // <0 = inválido
            let ponto = PontoTelemetria(
                lat: loc.coordinate.latitude,
                lon: loc.coordinate.longitude,
                velocidadeKmh: velocidadeKmh,
                nivelBateria: ultimoNivelBateria.map { Double($0) },
                precisaoM: loc.horizontalAccuracy,
                estado: nomeEstado(policy.estado),
                capturadoEm: fixMs // epoch ms do fix
            )
            store.adicionar(ponto)
            aceitos += 1
        }
        guard aceitos > 0 else { return }
        log("+\(aceitos) ponto(s) [\(nomeEstado(policy.estado))]") // sem coordenadas — LGPD
        // AO_VIVO é a única config com uploadImediato (TRACKING_CONFIGS) — upload por ponto
        if policy.estado == TrackingState.AO_VIVO {
            dispararUpload(motivo: "upload_imediato_ao_vivo")
        } else {
            publicar()
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        log("GPS erro: \(error.localizedDescription)")
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            if jornadaPendenteAposPermissao {
                jornadaPendenteAposPermissao = false
                comecarJornadaDeFato()
            }
            if manager.authorizationStatus == .authorizedWhenInUse {
                // Upgrade em estágio: geofence em background e rastreio da jornada
                // pedem Always; o iOS só mostra o 2º prompt depois de uso real.
                locationManager.requestAlwaysAuthorization()
            }
        case .denied, .restricted:
            jornadaPendenteAposPermissao = false
            log("permissão de localização NEGADA — jornada não iniciada")
        default:
            break // .notDetermined: esperando o prompt
        }
    }

    // MARK: geofences (chegada na parada sem polling — §5 regra 3)

    private func armarGeofences() {
        guard temPermissaoLocalizacao() else {
            log("geofences NÃO armados — sem permissão de localização")
            return
        }
        // Limpa cerças de execuções anteriores (idempotente).
        locationManager.monitoredRegions.forEach { locationManager.stopMonitoring(for: $0) }
        for (i, coord) in PARADAS_MOCK_CRAVINHOS.enumerated() {
            let regiao = CLCircularRegion(
                center: coord,
                radius: Constantes.raioGeofenceM,
                identifier: "parada-\(i + 1)"
            )
            regiao.notifyOnEntry = true
            regiao.notifyOnExit = true
            // Armar JÁ DENTRO da região não dispara "chegou" falso (só a
            // travessia da borda dispara) — mesmo efeito do setInitialTrigger(0) Android.
            locationManager.startMonitoring(for: regiao)
        }
        log("geofences armados: \(PARADAS_MOCK_CRAVINHOS.count) paradas (\(Int(Constantes.raioGeofenceM))m)")
    }

    func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        guard jornadaAtiva, region.identifier.hasPrefix("parada-") else { return }
        log("geofence[\(region.identifier)] → chegou")
        aplicarSeJornada("ChegouNaParada(geofence)") { eventoChegouNaParada() }
    }

    func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        guard jornadaAtiva, region.identifier.hasPrefix("parada-") else { return }
        log("geofence[\(region.identifier)] → saiu")
        aplicarSeJornada("SaiuDaParada(geofence)") { eventoSaiuDaParada() }
    }

    func locationManager(_ manager: CLLocationManager, monitoringDidFailFor region: CLRegion?, withError error: Error) {
        log("geofence[\(region?.identifier ?? "?")] FALHOU: \(error.localizedDescription)")
    }

    // MARK: activity recognition (acelerômetro ~grátis decide se o GPS liga — §5 regra 1)

    private func iniciarMotion() {
        guard CMMotionActivityManager.isActivityAvailable() else {
            // Simulador não tem motion — os botões de debug cobrem o estado.
            log("motion activity INDISPONÍVEL (simulador?) — movimento não detecta; use os botões debug")
            return
        }
        switch CMMotionActivityManager.authorizationStatus() {
        case .denied, .restricted:
            log("motion activity SEM permissão — movimento não detecta (GPS só via debug/geofence)")
            return
        default:
            break // .notDetermined: o primeiro startActivityUpdates dispara o prompt
        }
        motionManager.startActivityUpdates(to: .main) { [weak self] activity in
            self?.receberAtividade(activity)
        }
    }

    /// Tradução CMMotionActivity → MovimentoDetectado — mesma regra do
    /// ActivityReceiver.kt: veículo/bicicleta/a pé/correndo = movendo;
    /// stationary só vira "parou" PROLONGADO (2 leituras ~30 s), para não
    /// matar o GPS num solavante do sinal.
    private func receberAtividade(_ activity: CMMotionActivity?) {
        guard let a = activity else { return }
        let movendo: Bool?
        if a.automotive || a.cycling || a.walking || a.running {
            paradasSeguidasEstacionado = 0
            movendo = true
        } else if a.stationary {
            // Android usava confiança >= 75/100 ≈ medium+; low ainda é solavante
            if a.confidence == .medium || a.confidence == .high {
                paradasSeguidasEstacionado += 1
                if paradasSeguidasEstacionado >= Constantes.leiturasParadoConsecutivas {
                    paradasSeguidasEstacionado = 0
                    movendo = false
                } else {
                    movendo = nil // parado ainda não confirmado
                }
            } else {
                movendo = nil
            }
        } else {
            movendo = nil // unknown: mantém o estado atual
        }
        guard let m = movendo else { return }
        aplicarSeJornada("MovimentoDetectado(\(m))") { eventoMovimentoDetectado(movendo: m) }
    }

    // MARK: bateria (sem polling — notificações do UIDevice)

    private func observarBateria() {
        UIDevice.current.isBatteryMonitoringEnabled = true
        // batteryLevelDidChange dispara em ~5%; batteryStateDidChange no plug —
        // dedupe por 1% (como o Android) está no lerBateria.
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
        let nivel = UIDevice.current.batteryLevel // 0..1; -1 = desconhecido (simulador)
        guard nivel >= 0 else { return }
        let pct = Int((nivel * 100).rounded())
        guard pct != ultimaBateriaPct else { return } // só 1% conta (não dispara à toa)
        ultimaBateriaPct = pct
        ultimoNivelBateria = nivel
        aplicarSeJornada("NivelBateria(\(pct)%)") { eventoNivelBateria(nivel: nivel) }
    }

    // MARK: upload em batch (nunca request por ponto — §5 regra 4)

    private func iniciarLoopUpload() {
        guard timerUpload == nil else { return }
        let timer = Timer(timeInterval: Constantes.intervaloUploadS, repeats: true) { [weak self] _ in
            self?.dispararUpload(motivo: "janela_3min")
        }
        RunLoop.main.add(timer, forMode: .common) // .common: não trava durante scroll/UI
        timerUpload = timer
    }

    private func dispararUpload(motivo: String) {
        if uploadEmVoo {
            // Comando chegou com upload em voo (transição + janela): marca e
            // reenvia ao concluir — semântica do mutex do Android.
            uploadPendente = true
            return
        }
        let lote = store.espiar(Constantes.tamanhoLote)
        guard !lote.isEmpty else { publicar(); return }

        uploadEmVoo = true
        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let self else { return }
            // suspend fun do Kotlin → completion handler no Swift. Timeout manual
            // (semáforo na fila utilitária, nunca na main) espelhando o
            // withTimeoutOrNull(15s) do Android — Ktor/Darwin não tem timeout por chamada aqui.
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
                    if self.uploadPendente { // havia comando enfileirado — reenvia
                        self.uploadPendente = false
                        self.dispararUpload(motivo: "reenvio_pendente")
                    }
                }
                if expirou {
                    self.log("upload[\(motivo)] timeout — fila preservada")
                } else if ok {
                    self.store.confirmar(lote.count) // ACK: só agora sai da fila
                    self.log("upload[\(motivo)]: \(lote.count) ponto(s) enviados")
                } else {
                    self.log("upload[\(motivo)] FALHOU — \(lote.count) ponto(s) seguem na fila")
                }
                self.publicar()
            }
        }
    }

    // MARK: publicação p/ UI e log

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

    /// Linha no topo do log (sem coordenadas — LGPD §5).
    private func log(_ linha: String) {
        assert(Thread.isMainThread)
        let hora = Self.formatoHora.string(from: Date())
        ui.log = Array((["\(hora)  \(linha)"] + ui.log).prefix(Constantes.logMaxLinhas))
    }

    // MARK: MAPA shared→Swift (construção de eventos e nomes)
    //
    // ÚNICO lugar do app que instancia tipos do framework `shared` — se a
    // grafia gerada no Mac diferir (ex.: `shared` vs `init`, label de
    // parâmetro), ajusta SÓ aqui. Premissas (Kotlin 2.1, plugin cocoapods):
    //   · sealed interface → subclasses de mesmo nome (TrackingEventJornadaIniciada…)
    //   · data object → instância singleton `shared` (ex.: TrackingEventJornadaIniciada.shared)
    //   · data class → init com todos os args (default args NÃO vêm no init)
    //   · enum Kotlin → classe com instâncias estáticas (TrackingState.PARADO), == via isEqual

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

    /// Espelho de TRACKING_CONFIGS (só exibição). Não lemos o mapa Kotlin da
    ///qui (KotlinDictionary no Swift é frágil); o comportamento real (taxas,
    ///upload imediato) continua vindo da policy — se mudar config no Kotlin,
    ///atualizar estas strings.
    private func descricaoConfig(_ e: EstadoTracking) -> String {
        switch e {
        case .parado: return "GPS desligado · geofence cuida da chegada"
        case .emMovimento: return "GPS ligado · 1 ponto/20s · BALANCED"
        case .aoVivo: return "GPS ligado · 1 ponto/5s · HIGH · upload imediato"
        case .reserva: return "GPS ligado · 1 ponto/60s · BALANCED"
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
