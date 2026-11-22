import SwiftUI

// Entry point do app do motoboy (iOS).
//
// O TrackingService vive no escopo do App (não da View): assim ele sobrevive a
// navegação e a relances em background (geofence que acorda o processo recria
// a árvore — jornada morta = eventos ignorados, mesmo guard do Android).
// O TrackRecorder (PoC rotas/ — gravar traçados de ônibus) segue o mesmo
// racional: no escopo do App, a gravação NÃO morre se a pessoa trocar de aba.
// Tema dark permanente — o app é usado na rua, em sol.

@main
struct entregalocalApp: App {
    @StateObject private var servico = TrackingService()
    @StateObject private var gravador = TrackRecorder()

    var body: some Scene {
        WindowGroup {
            TabView {
                JornadaView()
                    .environmentObject(servico)
                    .tabItem { Label("Jornada", systemImage: "shippingbox.fill") }
                RegistrarTrajetoView()
                    .environmentObject(gravador)
                    .tabItem { Label("Trajeto", systemImage: "bus") }
            }
            .preferredColorScheme(.dark)
        }
    }
}
