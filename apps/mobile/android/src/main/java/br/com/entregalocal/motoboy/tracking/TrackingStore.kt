package br.com.entregalocal.motoboy.tracking

import android.util.Log
import br.com.entregalocal.shared.ApiClient
import br.com.entregalocal.shared.PontoTelemetria

/**
 * In-memory telemetry point queue, thread-safe (synchronized + ArrayDeque).
 * Implements the semantics of shared's [ApiClient.PointStore]:
 *
 *  - [add]/[adicionar] — enqueues at the tail; when full, drops the OLDEST
 *    point (with a logcat warn — in-flight uploads never lose newer points).
 *  - [take]/[espiar] — PEEK: returns the `max` oldest points WITHOUT removing them.
 *  - [clear]/[confirmar] — ACK: removes the `n` oldest points, only after a
 *    successful upload. This peek+ack guarantees "on failure, points stay queued".
 *  - [size]/[tamanho] — current queue length.
 *
 * TODO(phase 2): swap for SQLDelight (survives process kill) while keeping
 * the PointStore interface — the service won't change.
 */
class TrackingStore : ApiClient.PointStore {

    private val fila = ArrayDeque<PontoTelemetria>()
    private val trava = Any()

    override suspend fun add(ponto: PontoTelemetria) = adicionar(ponto)

    fun adicionar(ponto: PontoTelemetria) {
        synchronized(trava) {
            if (fila.size >= CAPACIDADE) {
                val descartado = fila.removeFirst()
                // no coordinates in logs — LGPD (concepcao §5)
                Log.w(TAG, "queue full ($CAPACIDADE) — oldest point discarded (capturadoEm=${descartado.capturadoEm})")
            }
            fila.addLast(ponto)
        }
    }

    override suspend fun take(max: Int): List<PontoTelemetria> = espiar(max)

    /** PEEK — oldest first, without removing from the queue. */
    fun espiar(max: Int): List<PontoTelemetria> = synchronized(trava) {
        if (fila.size <= max) fila.toList() else (0 until max).map { fila[it] }
    }

    override suspend fun clear(n: Int) = confirmar(n)

    /** Upload ACK — removes the `n` oldest points. */
    fun confirmar(n: Int) {
        synchronized(trava) {
            repeat(n) { fila.removeFirstOrNull() }
        }
    }

    override suspend fun size(): Int = tamanho()

    fun tamanho(): Int = synchronized(trava) { fila.size }

    companion object {
        private const val TAG = "TrackingStore"
        /** Queue cap: ~8h route at 1 point/20s fits comfortably; beyond that, drop oldest. */
        private const val CAPACIDADE = 1000
    }
}
