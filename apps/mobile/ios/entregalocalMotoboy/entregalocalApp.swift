import SwiftUI

// Entry point of the courier app (iOS).
//
// TrackingService lives at App scope (not View scope): this way it survives
// navigation and background relaunches (a geofence waking the process recreates
// the view tree — dead shift = events ignored, same guard as Android).
// TrackRecorder (routes/ PoC — record bus tracks) follows the same rationale:
// at App scope, recording does NOT die if the user switches tabs.
// Permanent dark theme — the app is used outdoors in sunlight.

@main
struct entregalocalApp: App {
    @StateObject private var service = TrackingService()
    @StateObject private var recorder = TrackRecorder()

    var body: some Scene {
        WindowGroup {
            TabView {
                ShiftView()
                    .environmentObject(service)
                    .tabItem { Label("Shift", systemImage: "shippingbox.fill") }
                RecordTrackView()
                    .environmentObject(recorder)
                    .tabItem { Label("Track", systemImage: "bus") }
            }
            .preferredColorScheme(.dark)
        }
    }
}
