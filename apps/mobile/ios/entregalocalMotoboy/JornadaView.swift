import SwiftUI

// "Today's shift" screen — SwiftUI mirror of TelaJornada in MainActivity.kt.
// The UI only OBSERVES: real state comes from TrackingService (which runs
// shared TrackingPolicy); stops are display mocks until login/route exist.

// ---- palette (dark) — badge colors follow §5 state spec ----

private let corParado = Color(hex: 0x9E9E9E) // gray
private let corEmMovimento = Color(hex: 0x4FC3F7) // blue
private let corAoVivo = Color(hex: 0x81C784) // green
private let corReserva = Color(hex: 0xFFB74D) // orange
private let corTextoSuave = Color(hex: 0x9AA4AD)
private let corFundo = Color(hex: 0x101418)
private let corSuperficie = Color(hex: 0x161B20)
private let corTextoBadge = Color(hex: 0x0B0E11)

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

// ---- main screen ----

struct JornadaView: View {
    @EnvironmentObject private var servico: TrackingService
    @State private var paradas = paradasMockCravinhos()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                CabecalhoJornada(
                    estado: servico.ui.estado,
                    configDescricao: servico.ui.configDescricao,
                    emReserva: servico.ui.emReserva,
                    pontosNaFila: servico.ui.pontosNaFila,
                    bateria: servico.ui.bateria,
                    aoVivoAteMs: servico.ui.aoVivoAteMs
                )

                Button {
                    if servico.ui.jornadaAtiva {
                        servico.encerrarJornada()
                    } else {
                        servico.iniciarJornada()
                    }
                } label: {
                    Text(servico.ui.jornadaAtiva ? "End shift" : "Start shift")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)

                Text("Forced events (debug) — real ones come from geofence/activity/battery")
                    .font(.footnote)
                    .foregroundColor(corTextoSuave)

                HStack(spacing: 8) {
                    BotaoDebug("Live 90s", habilitado: servico.ui.jornadaAtiva) {
                        // TODO(fase 2): live mode arrives via dashboard push, not button
                        servico.debugAoVivo90s()
                    }
                }
                HStack(spacing: 8) {
                    BotaoDebug("Arrived (debug)", habilitado: servico.ui.jornadaAtiva) {
                        servico.debugChegouNaParada()
                    }
                    BotaoDebug("Departed (debug)", habilitado: servico.ui.jornadaAtiva) {
                        servico.debugSaiuDaParada()
                    }
                }

                Text("Today's stops")
                    .font(.headline)
                ForEach(paradas) { parada in
                    CardParada(
                        parada: parada,
                        onCheguei: {
                            avancarParada(parada, de: "pendente", para: "chegou")
                            // same event the geofence fires automatically (100 m radius)
                            servico.debugChegouNaParada()
                        },
                        onEntregue: {
                            avancarParada(parada, de: "chegou", para: "entregue")
                        }
                    )
                }

                Text("Policy log")
                    .font(.headline)
                if servico.ui.log.isEmpty {
                    Text("No events applied — tap \"Start shift\".")
                        .font(.footnote)
                        .foregroundColor(corTextoSuave)
                } else {
                    ForEach(Array(servico.ui.log.enumerated()), id: \.offset) { _, linha in
                        Text(linha)
                            .font(.system(.footnote, design: .monospaced))
                            .foregroundColor(corTextoSuave)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            .padding(16)
        }
        .background(corFundo.ignoresSafeArea())
        .tint(corEmMovimento) // primary from Android theme (blue §5)
    }

    private func avancarParada(_ parada: ParadaMock, de: String, para novo: String) {
        paradas = paradas.map { $0.ordem == parada.ordem && $0.status == de ? $0.comStatus(novo) : $0 }
    }
}

// ---- components ----

private struct CabecalhoJornada: View {
    let estado: EstadoTracking
    let configDescricao: String
    let emReserva: Bool
    let pontosNaFila: Int
    let bateria: Float?
    let aoVivoAteMs: Int64

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Today's shift")
                .font(.title2.bold())

            HStack(spacing: 10) {
                Text(nomeEstado(estado))
                    .font(.footnote.bold())
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(corDoEstado(estado), in: RoundedRectangle(cornerRadius: 6))
                    .foregroundColor(corTextoBadge)

                let bateriaPct = bateria.map { Int(($0 * 100).rounded()) }
                Text("Battery \(bateriaPct.map { "\($0)%" } ?? "--")\(emReserva ? " · reserve" : "")")
                    .font(.footnote)
                    .foregroundColor(emReserva ? corReserva : corTextoSuave)

                if aoVivoAteMs > 0, estado == .aoVivo {
                    Text("until \(horaDe(aoVivoAteMs))")
                        .font(.footnote)
                        .foregroundColor(corAoVivo)
                }
            }

            // current config — mirror of TRACKING_CONFIGS (via IosTrackingService)
            Text(configDescricao)
                .font(.footnote)
                .foregroundColor(corTextoSuave)

            Text("\(pontosNaFila) points in queue")
                .font(.subheadline.weight(.semibold))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct BotaoDebug: View {
    let texto: String
    let habilitado: Bool
    let acao: () -> Void

    var body: some View {
        Button(action: acao) {
            Text(texto)
                .lineLimit(1)
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
        .disabled(!habilitado)
    }
}

private struct CardParada: View {
    let parada: ParadaMock
    let onCheguei: () -> Void
    let onEntregue: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text("#\(parada.ordem) · \(parada.cliente)")
                    .font(.subheadline.weight(.semibold))
                Text(parada.endereco)
                    .font(.footnote)
                    .foregroundColor(corTextoSuave)
                Text("ETA \(parada.etaMin) min · \(parada.status)")
                    .font(.footnote)
                    .foregroundColor(parada.status == "entregue" ? corAoVivo : corTextoSuave)
            }
            Spacer(minLength: 10)
            switch parada.status {
            case "pendente":
                Button("Arrived", action: onCheguei)
                    .buttonStyle(.borderedProminent)
            case "chegou":
                Button("Delivered", action: onEntregue)
                    .buttonStyle(.borderedProminent)
            default:
                Text("✓")
                    .font(.title3.bold())
                    .foregroundColor(corAoVivo)
            }
        }
        .padding(14)
        .background(corSuperficie, in: RoundedRectangle(cornerRadius: 12))
    }
}

// ---- helpers ----

private func corDoEstado(_ estado: EstadoTracking) -> Color {
    switch estado {
    case .parado: return corParado
    case .emMovimento: return corEmMovimento
    case .aoVivo: return corAoVivo
    case .reserva: return corReserva
    }
}

private func nomeEstado(_ estado: EstadoTracking) -> String {
    switch estado {
    case .parado: return "STOPPED"
    case .emMovimento: return "MOVING"
    case .aoVivo: return "LIVE"
    case .reserva: return "RESERVE"
    }
}

private func horaDe(_ epochMs: Int64) -> String {
    let f = DateFormatter()
    f.dateFormat = "HH:mm:ss"
    return f.string(from: Date(timeIntervalSince1970: Double(epochMs) / 1000))
}
