import SwiftUI

// Entry point do app do motoboy (iOS).
//
// O TrackingService vive no escopo do App (não da View): assim ele sobrevive a
// navegação e a relances em background (geofence que acorda o processo recria
// a árvore — jornada morta = eventos ignorados, mesmo guard do Android).
// Tema dark permanente — o app é usado na rua, em sol.

@main
struct entregalocalApp: App {
    @StateObject private var servico = TrackingService()

    var body: some Scene {
        WindowGroup {
            JornadaView()
                .environmentObject(servico)
                .preferredColorScheme(.dark)
        }
    }
}
