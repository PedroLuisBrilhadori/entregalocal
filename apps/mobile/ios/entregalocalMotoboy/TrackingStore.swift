import Foundation
import shared

/// Thread-safe in-memory queue for telemetry points (NSLock + Array) —
/// direct mirror of Android's `TrackingStore.kt`, same peek+ack semantics:
///
///  - `adicionar`      — appends to the tail; when full (cap 1000) drops the
///    OLDEST point (in-flight upload never loses a new point).
///  - `espiar(_:)`     — PEEK: returns the `max` oldest points WITHOUT removing.
///  - `confirmar(_:)`  — ACK: removes the `n` oldest points, only after a
///    successful upload. Peek+ack guarantees "on failure, points stay in queue".
///  - `tamanho`        — current queue length.
///
/// TODO(fase 2): swap for SQLDelight (survives process kill) while keeping
/// the contract — the service does not change.
final class TrackingStore {

    private let trava = NSLock()
    private var fila: [PontoTelemetria] = []

    /// Queue cap: ~8h of route at 1 point/20s fits comfortably; beyond that,
    /// drops the oldest point. Same capacity as Android.
    private let capacidade = 1000

    func adicionar(_ ponto: PontoTelemetria) {
        trava.lock()
        defer { trava.unlock() }
        if fila.count >= capacidade {
            let descartado = fila.removeFirst()
            // LGPD (design §5): NEVER log coordinates — timestamp only.
            NSLog("[TrackingStore] queue full (%d) — oldest point discarded (capturadoEm=%lld)", capacidade, descartado.capturadoEm)
        }
        fila.append(ponto)
    }

    /// PEEK — oldest first, without removing from the queue.
    func espiar(_ max: Int) -> [PontoTelemetria] {
        trava.lock()
        defer { trava.unlock() }
        return Array(fila.prefix(max))
    }

    /// Upload ACK — removes the `n` oldest points.
    func confirmar(_ n: Int) {
        trava.lock()
        defer { trava.unlock() }
        fila.removeFirst(min(n, fila.count))
    }

    var tamanho: Int {
        trava.lock()
        defer { trava.unlock() }
        return fila.count
    }
}
