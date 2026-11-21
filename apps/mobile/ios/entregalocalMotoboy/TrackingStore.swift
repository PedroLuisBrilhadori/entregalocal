import Foundation
import shared

/// Fila em memória dos pontos de telemetria, thread-safe (NSLock + Array) —
/// espelho direto do `TrackingStore.kt` do Android, mesma semântica peek+ack:
///
///  - `adicionar`      — enfileira no fim; fila cheia (cap 1000) descarta o
///    MAIS ANTIGO (o upload em voo nunca perde ponto novo).
///  - `espiar(_:)`     — PEEK: devolve os `max` mais antigos SEM remover.
///  - `confirmar(_:)`  — ACK: remove os `n` mais antigos, só após upload
///    bem-sucedido. É o peek+ack que garante "em falha, pontos ficam na fila".
///  - `tamanho`        — comprimento atual.
///
/// TODO(fase 2): trocar por SQLDelight (sobrevive a kill do processo) mantendo
/// o contrato — o serviço não muda.
final class TrackingStore {

    private let trava = NSLock()
    private var fila: [PontoTelemetria] = []

    /// Cap da fila: ~8h de rota a 1 ponto/20s caberia folgado; passou disso,
    /// descarta o mais antigo. Mesma capacidade do Android.
    private let capacidade = 1000

    func adicionar(_ ponto: PontoTelemetria) {
        trava.lock()
        defer { trava.unlock() }
        if fila.count >= capacidade {
            let descartado = fila.removeFirst()
            // LGPD (concepção §5): NUNCA coordenadas em log — só timestamp.
            NSLog("[TrackingStore] fila cheia (%d) — ponto mais antigo descartado (capturadoEm=%lld)", capacidade, descartado.capturadoEm)
        }
        fila.append(ponto)
    }

    /// PEEK — os mais antigos primeiro, sem remover da fila.
    func espiar(_ max: Int) -> [PontoTelemetria] {
        trava.lock()
        defer { trava.unlock() }
        return Array(fila.prefix(max))
    }

    /// ACK do upload — remove os `n` mais antigos.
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
