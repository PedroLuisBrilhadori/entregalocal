import SwiftUI

// Tela "Jornada de hoje" — espelho SwiftUI da TelaJornada do MainActivity.kt.
// A UI só OBSERVA: estado real vem do TrackingService (que roda a TrackingPolicy
// do shared); paradas são mock de exibição até existir login/rota.

// ---- paleta (dark) — cores do badge seguem a spec de estados do §5 ----

private let corParado = Color(hex: 0x9E9E9E) // cinza
private let corEmMovimento = Color(hex: 0x4FC3F7) // azul
private let corAoVivo = Color(hex: 0x81C784) // verde
private let corReserva = Color(hex: 0xFFB74D) // laranja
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

// ---- tela principal ----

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
                    Text(servico.ui.jornadaAtiva ? "Encerrar jornada" : "Iniciar jornada")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)

                Text("Eventos forçados (debug) — os reais vêm de geofence/activity/bateria")
                    .font(.footnote)
                    .foregroundColor(corTextoSuave)

                HStack(spacing: 8) {
                    BotaoDebug("Ao vivo 90s", habilitado: servico.ui.jornadaAtiva) {
                        // TODO(fase 2): ao vivo chega por push do dashboard, não por botão
                        servico.debugAoVivo90s()
                    }
                }
                HStack(spacing: 8) {
                    BotaoDebug("Cheguei (debug)", habilitado: servico.ui.jornadaAtiva) {
                        servico.debugChegouNaParada()
                    }
                    BotaoDebug("Sai (debug)", habilitado: servico.ui.jornadaAtiva) {
                        servico.debugSaiuDaParada()
                    }
                }

                Text("Paradas de hoje")
                    .font(.headline)
                ForEach(paradas) { parada in
                    CardParada(
                        parada: parada,
                        onCheguei: {
                            avancarParada(parada, de: "pendente", para: "chegou")
                            // o mesmo evento que o geofence dispara sozinho (raio 100 m)
                            servico.debugChegouNaParada()
                        },
                        onEntregue: {
                            avancarParada(parada, de: "chegou", para: "entregue")
                        }
                    )
                }

                Text("Log da policy")
                    .font(.headline)
                if servico.ui.log.isEmpty {
                    Text("Nenhum evento aplicado — toque em \"Iniciar jornada\".")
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
        .tint(corEmMovimento) // primary do tema Android (azul §5)
    }

    private func avancarParada(_ parada: ParadaMock, de: String, para novo: String) {
        paradas = paradas.map { $0.ordem == parada.ordem && $0.status == de ? $0.comStatus(novo) : $0 }
    }
}

// ---- componentes ----

private struct CabecalhoJornada: View {
    let estado: EstadoTracking
    let configDescricao: String
    let emReserva: Bool
    let pontosNaFila: Int
    let bateria: Float?
    let aoVivoAteMs: Int64

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Jornada de hoje")
                .font(.title2.bold())

            HStack(spacing: 10) {
                Text(nomeEstado(estado))
                    .font(.footnote.bold())
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(corDoEstado(estado), in: RoundedRectangle(cornerRadius: 6))
                    .foregroundColor(corTextoBadge)

                let bateriaPct = bateria.map { Int(($0 * 100).rounded()) }
                Text("Bateria \(bateriaPct.map { "\($0)%" } ?? "--")\(emReserva ? " · reserva" : "")")
                    .font(.footnote)
                    .foregroundColor(emReserva ? corReserva : corTextoSuave)

                if aoVivoAteMs > 0, estado == .aoVivo {
                    Text("até \(horaDe(aoVivoAteMs))")
                        .font(.footnote)
                        .foregroundColor(corAoVivo)
                }
            }

            // config atual — espelho de TRACKING_CONFIGS (via IosTrackingService)
            Text(configDescricao)
                .font(.footnote)
                .foregroundColor(corTextoSuave)

            Text("\(pontosNaFila) pontos na fila")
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
                Button("Cheguei", action: onCheguei)
                    .buttonStyle(.borderedProminent)
            case "chegou":
                Button("Entregue", action: onEntregue)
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
    case .parado: return "PARADO"
    case .emMovimento: return "EM MOVIMENTO"
    case .aoVivo: return "AO VIVO"
    case .reserva: return "RESERVA"
    }
}

private func horaDe(_ epochMs: Int64) -> String {
    let f = DateFormatter()
    f.dateFormat = "HH:mm:ss"
    return f.string(from: Date(timeIntervalSince1970: Double(epochMs) / 1000))
}
