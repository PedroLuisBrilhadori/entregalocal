import SwiftUI

// Entry point of the courier app (iOS).
//
// TrackingService lives at App scope (not View scope): this way it survives
// navigation and background relaunches (a geofence waking the process recreates
// the view tree — dead shift = events ignored, same guard as Android).
// TrackRecorder (rotas/ PoC — record bus tracks) follows the same rationale:
// at App scope, recording does NOT die if the user switches tabs.
// Permanent dark theme — the app is used outdoors in sunlight.

@main
struct entregalocalApp: App {
    @StateObject private var servico = TrackingService()
    @StateObject private var gravador = TrackRecorder()

    var body: some Scene {
        WindowGroup {
            TabView {
                JornadaView()
                    .environmentObject(servico)
                    .tabItem { Label("Shift", systemImage: "shippingbox.fill") }
                RegistrarTrajetoView()
                    .environmentObject(gravador)
                    .tabItem { Label("Track", systemImage: "bus") }
            }
            .preferredColorScheme(.dark)
        }
    }
}
