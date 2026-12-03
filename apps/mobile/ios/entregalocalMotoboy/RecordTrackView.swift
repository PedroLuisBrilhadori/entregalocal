import SwiftUI

// "Record route" screen — PoC routes/ (mapping regional bus lines).
// Maintainer/researcher FIELD tool: chooses line/direction/via,
// records the run and exports GPX following pipeline conventions
// (routes/docs/collection-protocol.md) — then `ingest_track.py` runs and the map
// appears on the public transit site.
//
// UI only OBSERVES TrackRecorder (same pattern as ShiftView). Local palette
// = same as ShiftView (dark mode, street use).

private let colorSuccess = Color(hex: 0x81C784)   // green (recording)
private let colorDanger = Color(hex: 0xE57373)    // red (stop/discard)
private let colorMutedText = Color(hex: 0x9AA4AD)
private let colorBackground = Color(hex: 0x101418)
private let colorSurface = Color(hex: 0x161B20)

struct RecordTrackView: View {
    @EnvironmentObject private var recorder: TrackRecorder

    // selection before starting (becomes TripConfig on Start button)
    @State private var line = "cravinhos"
    @State private var direction = "outbound"
    @State private var via = "A"

    // ticker for duration/average speed to track the clock
    @State private var now = Date()
    private let ticker = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("Record Route")
                    .font(.title2.bold())
                Text("Record the entire bus trip (from boarding to destination) — generates track and stops on the public transit site.")
                    .font(.footnote)
                    .foregroundColor(colorMutedText)

                if recorder.ui.recording {
                    RecordingStatsCard(recorder: recorder, now: now)
                } else {
                    TripForm(line: $line, direction: $direction, via: $via)
                }

                Button {
                    if recorder.ui.recording {
                        recorder.stop()
                    } else {
                        recorder.updateConfig(TripConfig(
                            line: line,
                            direction: direction,
                            via: line == "cravinhos" ? via : ""))
                        recorder.start()
                    }
                } label: {
                    Text(recorder.ui.recording ? "Stop and Save GPX" : "Start Recording")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(recorder.ui.recording ? colorDanger : colorSuccess)

                if recorder.ui.recording {
                    Text("You can lock the screen or minimize the app — the blue bar indicates recording. Start recording AT the boarding point.")
                        .font(.footnote)
                        .foregroundColor(colorMutedText)
                }

                if let file = recorder.ui.lastFile {
                    ExportCard(file: file, onDiscard: {
                        recorder.discardLast()
                    })
                } else if let notice = recorder.ui.notice {
                    Text(notice)
                        .font(.footnote)
                        .foregroundColor(colorMutedText)
                }

                PrivacyFooter()
            }
            .padding(16)
        }
        .background(colorBackground.ignoresSafeArea())
        .onReceive(ticker) { now = $0 }
    }
}

// MARK: - form (trip config)

private struct TripForm: View {
    @Binding var line: String
    @Binding var direction: String
    @Binding var via: String

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Picker("Line", selection: $line) {
                Text("Cravinhos ⇄ Ribeirão").tag("cravinhos")
                Text("Jardinópolis ⇄ Ribeirão").tag("jardinopolis")
            }
            .pickerStyle(.segmented)

            Picker("Direction", selection: $direction) {
                Text("Outbound (→ Ribeirão)").tag("outbound")
                Text("Inbound (← Ribeirão)").tag("inbound")
            }
            .pickerStyle(.segmented)

            if line == "cravinhos" {
                Picker("Via", selection: $via) {
                    Text("A · Anhanguera").tag("A")
                    Text("B · Bonfim").tag("B")
                }
                .pickerStyle(.segmented)
            }

            let cfg = TripConfig(line: line, direction: direction,
                                 via: line == "cravinhos" ? via : "")
            VStack(alignment: .leading, spacing: 3) {
                Text("Generated file name")
                    .font(.footnote)
                    .foregroundColor(colorMutedText)
                Text(cfg.filename)
                    .font(.system(.footnote, design: .monospaced))
                    .foregroundColor(.primary)
                    .textSelection(.enabled)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(colorSurface, in: RoundedRectangle(cornerRadius: 10))
        }
    }
}

// MARK: - live stats

private struct RecordingStatsCard: View {
    @ObservedObject var recorder: TrackRecorder
    let now: Date

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                Circle().fill(colorSuccess).frame(width: 10, height: 10)
                    .opacity(0.5 + 0.5 * sin(now.timeIntervalSince1970 * 2 * .pi / 1.6))
                Text("RECORDING")
                    .font(.footnote.bold())
                    .foregroundColor(colorSuccess)
            }
            .frame(maxWidth: .infinity)

            HStack(spacing: 12) {
                RecordingStat(title: "points", value: "\(recorder.ui.points)")
                RecordingStat(title: "distance", value: String(format: "%.1f km", recorder.ui.distanceM / 1000))
                RecordingStat(title: "time", value: Self.fmtDuration(now.timeIntervalSince(recorder.ui.startedAt ?? now)))
                RecordingStat(title: "avg speed", value: avgSpeed)
            }
        }
        .padding(14)
        .background(colorSurface, in: RoundedRectangle(cornerRadius: 12))
    }

    private var avgSpeed: String {
        let s = now.timeIntervalSince(recorder.ui.startedAt ?? now)
        guard s > 5 else { return "--" }
        return String(format: "%.0f km/h", (recorder.ui.distanceM / s) * 3.6)
    }

    static func fmtDuration(_ s: TimeInterval) -> String {
        let m = Int(s) / 60, sec = Int(s) % 60
        return String(format: "%d:%02d", m, sec)
    }
}

private struct RecordingStat: View {
    let title: String
    let value: String

    var body: some View {
        VStack(spacing: 2) {
            Text(value)
                .font(.headline.monospacedDigit())
            Text(title)
                .font(.caption2)
                .foregroundColor(colorMutedText)
        }
        .frame(maxWidth: .infinity)
    }
}

// MARK: - recorded GPX export

private struct ExportCard: View {
    let file: URL
    let onDiscard: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Recorded GPX")
                .font(.headline)
            Text(file.lastPathComponent)
                .font(.system(.footnote, design: .monospaced))
                .textSelection(.enabled)

            HStack(spacing: 10) {
                ShareLink(item: file) {
                    Label("Share GPX", systemImage: "square.and.arrow.up")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(colorSuccess)

                Button(action: onDiscard) {
                    Label("Discard", systemImage: "trash")
                }
                .buttonStyle(.bordered)
                .tint(colorDanger)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(colorSurface, in: RoundedRectangle(cornerRadius: 12))
    }
}

// MARK: - LGPD footer

private struct PrivacyFooter: View {
    var body: some View {
        Text("The route is personal location data (LGPD): it remains solely on this device until you export — nothing is uploaded automatically. In the pipeline (entregalocal/routes), raw tracks are never committed.")
            .font(.caption2)
            .foregroundColor(colorMutedText)
    }
}
