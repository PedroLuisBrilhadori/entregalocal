import Foundation
import shared

/// Thread-safe in-memory queue for telemetry points (NSLock + Array) —
/// direct mirror of Android's `TrackingStore.kt`, same peek+ack semantics:
///
///  - `add(_:)`   — appends to the tail; when full (cap 1000) drops the
///    OLDEST point (in-flight upload never loses a new point).
///  - `peek(_:)`  — PEEK: returns the `max` oldest points WITHOUT removing.
///  - `ack(_:)`   — ACK: removes the `n` oldest points, only after a
///    successful upload. Peek+ack guarantees "on failure, points stay in queue".
///  - `count`     — current queue length.
///
/// TODO(phase 2): swap for SQLDelight (survives process kill) while keeping
/// the contract — the service does not change.
final class TrackingStore {

    private let lock = NSLock()
    private var queue: [TelemetryPoint] = []

    /// Queue cap: ~8h of route at 1 point/20s fits comfortably; beyond that,
    /// drops the oldest point. Same capacity as Android.
    private let capacity = 1000

    func add(_ point: TelemetryPoint) {
        lock.lock()
        defer { lock.unlock() }
        if queue.count >= capacity {
            let discarded = queue.removeFirst()
            // LGPD (docs/architecture-concept.md §5): NEVER log coordinates — timestamp only.
            NSLog("[TrackingStore] queue full (%d) — oldest point discarded (capturedAt=%lld)", capacity, discarded.capturedAt)
        }
        queue.append(point)
    }

    /// PEEK — oldest first, without removing from the queue.
    func peek(_ max: Int) -> [TelemetryPoint] {
        lock.lock()
        defer { lock.unlock() }
        return Array(queue.prefix(max))
    }

    /// Upload ACK — removes the `n` oldest points.
    func ack(_ n: Int) {
        lock.lock()
        defer { lock.unlock() }
        queue.removeFirst(min(n, queue.count))
    }

    var count: Int {
        lock.lock()
        defer { lock.unlock() }
        return queue.count
    }
}
