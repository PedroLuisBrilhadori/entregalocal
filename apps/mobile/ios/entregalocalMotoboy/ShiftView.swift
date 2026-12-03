import SwiftUI

// "Today's shift" screen — SwiftUI mirror of ShiftScreen in MainActivity.kt.
// The UI only OBSERVES: real state comes from TrackingService (which runs
// shared TrackingPolicy); stops are display mocks until login/route exist.

// ---- palette (dark) — badge colors follow §5 state spec ----

private let colorStopped = Color(hex: 0x9E9E9E) // gray
private let colorMoving = Color(hex: 0x4FC3F7) // blue
private let colorLive = Color(hex: 0x81C784) // green
private let colorReserve = Color(hex: 0xFFB74D) // orange
private let colorMutedText = Color(hex: 0x9AA4AD)
private let colorBackground = Color(hex: 0x101418)
private let colorSurface = Color(hex: 0x161B20)
private let colorBadgeText = Color(hex: 0x0B0E11)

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

struct ShiftView: View {
    @EnvironmentObject private var service: TrackingService
    @State private var stops = mockCravinhosStops()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                ShiftHeader(
                    state: service.ui.state,
                    configDescription: service.ui.configDescription,
                    inReserve: service.ui.inReserve,
                    pointsInQueue: service.ui.pointsInQueue,
                    battery: service.ui.battery,
                    liveUntilMs: service.ui.liveUntilMs
                )

                Button {
                    if service.ui.shiftActive {
                        service.endShift()
                    } else {
                        service.startShift()
                    }
                } label: {
                    Text(service.ui.shiftActive ? "End shift" : "Start shift")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)

                Text("Forced events (debug) — real ones come from geofence/activity/battery")
                    .font(.footnote)
                    .foregroundColor(colorMutedText)

                HStack(spacing: 8) {
                    DebugButton("Live 90s", enabled: service.ui.shiftActive) {
                        // TODO(phase 2): live mode arrives via dashboard push, not button
                        service.debugLive90s()
                    }
                }
                HStack(spacing: 8) {
                    DebugButton("Arrived (debug)", enabled: service.ui.shiftActive) {
                        service.debugArrivedAtStop()
                    }
                    DebugButton("Departed (debug)", enabled: service.ui.shiftActive) {
                        service.debugDepartedStop()
                    }
                }

                Text("Today's stops")
                    .font(.headline)
                ForEach(stops) { stop in
                    StopCard(
                        stop: stop,
                        onArrived: {
                            advanceStop(stop, from: "pending", to: "arrived")
                            // same event the geofence fires automatically (100 m radius)
                            service.debugArrivedAtStop()
                        },
                        onDelivered: {
                            advanceStop(stop, from: "arrived", to: "delivered")
                        }
                    )
                }

                Text("Policy log")
                    .font(.headline)
                if service.ui.log.isEmpty {
                    Text("No events applied — tap \"Start shift\".")
                        .font(.footnote)
                        .foregroundColor(colorMutedText)
                } else {
                    ForEach(Array(service.ui.log.enumerated()), id: \.offset) { _, line in
                        Text(line)
                            .font(.system(.footnote, design: .monospaced))
                            .foregroundColor(colorMutedText)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            .padding(16)
        }
        .background(colorBackground.ignoresSafeArea())
        .tint(colorMoving) // primary from Android theme (blue §5)
    }

    private func advanceStop(_ stop: MockStop, from: String, to next: String) {
        stops = stops.map { $0.sequence == stop.sequence && $0.status == from ? $0.withStatus(next) : $0 }
    }
}

// ---- components ----

private struct ShiftHeader: View {
    let state: UiTrackingState
    let configDescription: String
    let inReserve: Bool
    let pointsInQueue: Int
    let battery: Float?
    let liveUntilMs: Int64

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Today's shift")
                .font(.title2.bold())

            HStack(spacing: 10) {
                Text(stateName(state))
                    .font(.footnote.bold())
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(stateColor(state), in: RoundedRectangle(cornerRadius: 6))
                    .foregroundColor(colorBadgeText)

                let batteryPct = battery.map { Int(($0 * 100).rounded()) }
                Text("Battery \(batteryPct.map { "\($0)%" } ?? "--")\(inReserve ? " · reserve" : "")")
                    .font(.footnote)
                    .foregroundColor(inReserve ? colorReserve : colorMutedText)

                if liveUntilMs > 0, state == .live {
                    Text("until \(formatTime(liveUntilMs))")
                        .font(.footnote)
                        .foregroundColor(colorLive)
                }
            }

            // current config — mirror of TRACKING_CONFIGS (via IosTrackingService)
            Text(configDescription)
                .font(.footnote)
                .foregroundColor(colorMutedText)

            Text("\(pointsInQueue) points in queue")
                .font(.subheadline.weight(.semibold))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct DebugButton: View {
    let text: String
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(text)
                .lineLimit(1)
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
        .disabled(!enabled)
    }
}

private struct StopCard: View {
    let stop: MockStop
    let onArrived: () -> Void
    let onDelivered: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text("#\(stop.sequence) · \(stop.customer)")
                    .font(.subheadline.weight(.semibold))
                Text(stop.address)
                    .font(.footnote)
                    .foregroundColor(colorMutedText)
                Text("ETA \(stop.etaMin) min · \(stop.status)")
                    .font(.footnote)
                    .foregroundColor(stop.status == "delivered" ? colorLive : colorMutedText)
            }
            Spacer(minLength: 10)
            switch stop.status {
            case "pending":
                Button("Arrived", action: onArrived)
                    .buttonStyle(.borderedProminent)
            case "arrived":
                Button("Delivered", action: onDelivered)
                    .buttonStyle(.borderedProminent)
            default:
                Text("✓")
                    .font(.title3.bold())
                    .foregroundColor(colorLive)
            }
        }
        .padding(14)
        .background(colorSurface, in: RoundedRectangle(cornerRadius: 12))
    }
}

// ---- helpers ----

private func stateColor(_ state: UiTrackingState) -> Color {
    switch state {
    case .stopped: return colorStopped
    case .moving: return colorMoving
    case .live: return colorLive
    case .reserve: return colorReserve
    }
}

private func stateName(_ state: UiTrackingState) -> String {
    switch state {
    case .stopped: return "STOPPED"
    case .moving: return "MOVING"
    case .live: return "LIVE"
    case .reserve: return "RESERVE"
    }
}

private func formatTime(_ epochMs: Int64) -> String {
    let f = DateFormatter()
    f.dateFormat = "HH:mm:ss"
    return f.string(from: Date(timeIntervalSince1970: Double(epochMs) / 1000))
}
