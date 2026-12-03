import SwiftUI

// "Record route" screen — PoC routes/ (mapping regional bus lines).
// Maintainer/researcher FIELD tool: chooses line/direction/via,
// records the run and exports GPX following pipeline conventions
// (rotas/docs/protocolo-coleta.md) — then `ingestar_track.py` runs and the map
// appears on the public transit site.
//
// UI only OBSERVES TrackRecorder (same pattern as JornadaView). Local palette
// = same as JornadaView (dark mode, street use).

private let corSucesso = Color(hex: 0x81C784)   // green (recording)
private let corPerigo = Color(hex: 0xE57373)    // red (stop/discard)
private let corTextoSuave = Color(hex: 0x9AA4AD)
private let corFundo = Color(hex: 0x101418)
private let corSuperficie = Color(hex: 0x161B20)

struct RegistrarTrajetoView: View {
    @EnvironmentObject private var gravador: TrackRecorder

    // selection before starting (becomes ConfigCorrida on Start button)
    @State private var linha = "cravinhos"
    @State private var sentido = "ida"
    @State private var via = "A"

    // ticker for duration/average speed to track the clock
    @State private var agora = Date()
    private let ticker = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("Record Route")
                    .font(.title2.bold())
                Text("Record the entire bus trip (from boarding to destination) — generates track and stops on the public transit site.")
                    .font(.footnote)
                    .foregroundColor(corTextoSuave)

                if gravador.ui.gravando {
                    CardStatsGravacao(recorder: gravador, agora: agora)
                } else {
                    FormularioCorrida(linha: $linha, sentido: $sentido, via: $via)
                }

                Button {
                    if gravador.ui.gravando {
                        gravador.parar()
                    } else {
                        gravador.atualizarConfig(ConfigCorrida(
                            linha: linha,
                            sentido: sentido,
                            via: linha == "cravinhos" ? via : ""))
                        gravador.iniciar()
                    }
                } label: {
                    Text(gravador.ui.gravando ? "Stop and Save GPX" : "Start Recording")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(gravador.ui.gravando ? corPerigo : corSucesso)

                if gravador.ui.gravando {
                    Text("You can lock the screen or minimize the app — the blue bar indicates recording. Start recording AT the boarding point.")
                        .font(.footnote)
                        .foregroundColor(corTextoSuave)
                }

                if let arquivo = gravador.ui.ultimoArquivo {
                    CardExportacao(arquivo: arquivo, onDescartar: {
                        gravador.descartarUltimo()
                    })
                } else if let aviso = gravador.ui.aviso {
                    Text(aviso)
                        .font(.footnote)
                        .foregroundColor(corTextoSuave)
                }

                RodapeLGPD()
            }
            .padding(16)
        }
        .background(corFundo.ignoresSafeArea())
        .onReceive(ticker) { agora = $0 }
    }
}

// MARK: - form (trip config)

private struct FormularioCorrida: View {
    @Binding var linha: String
    @Binding var sentido: String
    @Binding var via: String

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Picker("Line", selection: $linha) {
                Text("Cravinhos ⇄ Ribeirão").tag("cravinhos")
                Text("Jardinópolis ⇄ Ribeirão").tag("jardinopolis")
            }
            .pickerStyle(.segmented)

            Picker("Direction", selection: $sentido) {
                Text("Outbound (→ Ribeirão)").tag("ida")
                Text("Inbound (← Ribeirão)").tag("volta")
            }
            .pickerStyle(.segmented)

            if linha == "cravinhos" {
                Picker("Via", selection: $via) {
                    Text("A · Anhanguera").tag("A")
                    Text("B · Bonfim").tag("B")
                }
                .pickerStyle(.segmented)
            }

            let cfg = ConfigCorrida(linha: linha, sentido: sentido,
                                    via: linha == "cravinhos" ? via : "")
            VStack(alignment: .leading, spacing: 3) {
                Text("Generated file name")
                    .font(.footnote)
                    .foregroundColor(corTextoSuave)
                Text(cfg.nomeArquivo)
                    .font(.system(.footnote, design: .monospaced))
                    .foregroundColor(.primary)
                    .textSelection(.enabled)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(corSuperficie, in: RoundedRectangle(cornerRadius: 10))
        }
    }
}

// MARK: - live stats

private struct CardStatsGravacao: View {
    @ObservedObject var recorder: TrackRecorder
    let agora: Date

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                Circle().fill(corSucesso).frame(width: 10, height: 10)
                    .opacity(0.5 + 0.5 * sin(agora.timeIntervalSince1970 * 2 * .pi / 1.6))
                Text("RECORDING")
                    .font(.footnote.bold())
                    .foregroundColor(corSucesso)
            }
            .frame(maxWidth: .infinity)

            HStack(spacing: 12) {
                StatGravacao(titulo: "points", valor: "\(recorder.ui.pontos)")
                StatGravacao(titulo: "distance", valor: String(format: "%.1f km", recorder.ui.distanciaM / 1000))
                StatGravacao(titulo: "time", valor: Self.fmtDuracao(agora.timeIntervalSince(recorder.ui.iniciadoEm ?? agora)))
                StatGravacao(titulo: "avg speed", valor: velMedia)
            }
        }
        .padding(14)
        .background(corSuperficie, in: RoundedRectangle(cornerRadius: 12))
    }

    private var velMedia: String {
        let s = agora.timeIntervalSince(recorder.ui.iniciadoEm ?? agora)
        guard s > 5 else { return "--" }
        return String(format: "%.0f km/h", (recorder.ui.distanciaM / s) * 3.6)
    }

    static func fmtDuracao(_ s: TimeInterval) -> String {
        let m = Int(s) / 60, sec = Int(s) % 60
        return String(format: "%d:%02d", m, sec)
    }
}

private struct StatGravacao: View {
    let titulo: String
    let valor: String

    var body: some View {
        VStack(spacing: 2) {
            Text(valor)
                .font(.headline.monospacedDigit())
            Text(titulo)
                .font(.caption2)
                .foregroundColor(corTextoSuave)
        }
        .frame(maxWidth: .infinity)
    }
}

// MARK: - recorded GPX export

private struct CardExportacao: View {
    let arquivo: URL
    let onDescartar: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Recorded GPX")
                .font(.headline)
            Text(arquivo.lastPathComponent)
                .font(.system(.footnote, design: .monospaced))
                .textSelection(.enabled)

            HStack(spacing: 10) {
                ShareLink(item: arquivo) {
                    Label("Share GPX", systemImage: "square.and.arrow.up")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(corSucesso)

                Button(action: onDescartar) {
                    Label("Discard", systemImage: "trash")
                }
                .buttonStyle(.bordered)
                .tint(corPerigo)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(corSuperficie, in: RoundedRectangle(cornerRadius: 12))
    }
}

// MARK: - LGPD footer

private struct RodapeLGPD: View {
    var body: some View {
        Text("The route is personal location data (LGPD): it remains solely on this device until you export — nothing is uploaded automatically. In the pipeline (entregalocal/rotas), raw tracks are never committed.")
            .font(.caption2)
            .foregroundColor(corTextoSuave)
    }
}

