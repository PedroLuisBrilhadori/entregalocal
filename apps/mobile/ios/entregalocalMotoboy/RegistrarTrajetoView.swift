import SwiftUI

// Tela "Registrar trajeto" — PoC rotas/ (mapear linhas de ônibus da região).
// Ferramenta de CAMPO do mantenedor/pesquisador: escolhe linha/sentido/via,
// grava a corrida e exporta o GPX na convenção do pipeline
// (rotas/docs/protocolo-coleta.md) — depois é `ingestar_track.py` e o mapa
// aparece no transit.example.com.
//
// A UI só OBSERVA o TrackRecorder (mesmo padrão da JornadaView). Paleta
// local = mesma do JornadaView (dark, uso na rua).

private let corSucesso = Color(hex: 0x81C784)   // verde (gravando)
private let corPerigo = Color(hex: 0xE57373)    // vermelho (parar/descartar)
private let corTextoSuave = Color(hex: 0x9AA4AD)
private let corFundo = Color(hex: 0x101418)
private let corSuperficie = Color(hex: 0x161B20)

struct RegistrarTrajetoView: View {
    @EnvironmentObject private var gravador: TrackRecorder

    // seleção antes de iniciar (vira ConfigCorrida no botão Iniciar)
    @State private var linha = "cravinhos"
    @State private var sentido = "ida"
    @State private var via = "A"

    // ticker p/ duração/velocidade média andarem com o relógio
    @State private var agora = Date()
    private let ticker = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("Registrar trajeto")
                    .font(.title2.bold())
                Text("Grave a corrida de ônibus inteira (do embarque ao destino) — vira traçado e paradas no site do onibus.")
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
                    Text(gravador.ui.gravando ? "Parar e salvar GPX" : "Iniciar gravação")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(gravador.ui.gravando ? corPerigo : corSucesso)

                if gravador.ui.gravando {
                    Text("Pode travar a tela ou minimizar o app — a barra azul indica a gravação. Comece a gravar NO ponto de embarque.")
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

// MARK: - formulário (config da corrida)

private struct FormularioCorrida: View {
    @Binding var linha: String
    @Binding var sentido: String
    @Binding var via: String

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Picker("Linha", selection: $linha) {
                Text("Cravinhos ⇄ Ribeirão").tag("cravinhos")
                Text("Jardinópolis ⇄ Ribeirão").tag("jardinopolis")
            }
            .pickerStyle(.segmented)

            Picker("Sentido", selection: $sentido) {
                Text("Ida (→ Ribeirão)").tag("ida")
                Text("Volta (← Ribeirão)").tag("volta")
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
                Text("Arquivo que vai gerar")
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

// MARK: - stats ao vivo

private struct CardStatsGravacao: View {
    @ObservedObject var recorder: TrackRecorder
    let agora: Date

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                Circle().fill(corSucesso).frame(width: 10, height: 10)
                    .opacity(0.5 + 0.5 * sin(agora.timeIntervalSince1970 * 2 * .pi / 1.6))
                Text("GRAVANDO")
                    .font(.footnote.bold())
                    .foregroundColor(corSucesso)
            }
            .frame(maxWidth: .infinity)

            HStack(spacing: 12) {
                StatGravacao(titulo: "pontos", valor: "\(recorder.ui.pontos)")
                StatGravacao(titulo: "distância", valor: String(format: "%.1f km", recorder.ui.distanciaM / 1000))
                StatGravacao(titulo: "tempo", valor: Self.fmtDuracao(agora.timeIntervalSince(recorder.ui.iniciadoEm ?? agora)))
                StatGravacao(titulo: "vel. média", valor: velMedia)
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

// MARK: - exportação do GPX gravado

private struct CardExportacao: View {
    let arquivo: URL
    let onDescartar: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("GPX gravado")
                .font(.headline)
            Text(arquivo.lastPathComponent)
                .font(.system(.footnote, design: .monospaced))
                .textSelection(.enabled)

            HStack(spacing: 10) {
                ShareLink(item: arquivo) {
                    Label("Compartilhar GPX", systemImage: "square.and.arrow.up")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(corSucesso)

                Button(action: onDescartar) {
                    Label("Descartar", systemImage: "trash")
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

// MARK: - rodapé LGPD

private struct RodapeLGPD: View {
    var body: some View {
        Text("O trajeto é dado pessoal de localização (LGPD): fica só neste aparelho até você exportar — nada é enviado automaticamente. No pipeline (entregalocal/rotas), o track bruto nunca é commitado.")
            .font(.caption2)
            .foregroundColor(corTextoSuave)
    }
}
