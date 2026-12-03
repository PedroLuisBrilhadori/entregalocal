package br.com.entregalocal.motoboy.tracking

import android.util.Log
import br.com.entregalocal.shared.ApiClient
import br.com.entregalocal.shared.TelemetryPoint

/**
 * In-memory telemetry point queue, thread-safe (synchronized + ArrayDeque).
 * Implements the semantics of shared's [ApiClient.PointStore]:
 *
 *  - [add]/[enqueue] — enqueues at the tail; when full, drops the OLDEST
 *    point (with a logcat warn — in-flight uploads never lose newer points).
 *  - [take]/[peek] — PEEK: returns the `max` oldest points WITHOUT removing them.
 *  - [clear]/[ack] — ACK: removes the `n` oldest points, only after a
 *    successful upload. This peek+ack guarantees "on failure, points stay queued".
 *  - [size]/[currentSize] — current queue length.
 *
 * TODO(phase 2): swap for SQLDelight (survives process kill) while keeping
 * the PointStore interface — the service won't change.
 */
class TrackingStore : ApiClient.PointStore {

    private val queue = ArrayDeque<TelemetryPoint>()
    private val lock = Any()

    override suspend fun add(point: TelemetryPoint) = enqueue(point)

    fun enqueue(point: TelemetryPoint) {
        synchronized(lock) {
            if (queue.size >= CAPACITY) {
                val discarded = queue.removeFirst()
                // no coordinates in logs — LGPD (docs/architecture-concept.md §5)
                Log.w(TAG, "queue full ($CAPACITY) — oldest point discarded (capturedAt=${discarded.capturedAt})")
            }
            queue.addLast(point)
        }
    }

    override suspend fun take(max: Int): List<TelemetryPoint> = peek(max)

    /** PEEK — oldest first, without removing from the queue. */
    fun peek(max: Int): List<TelemetryPoint> = synchronized(lock) {
        if (queue.size <= max) queue.toList() else (0 until max).map { queue[it] }
    }

    override suspend fun clear(n: Int) = ack(n)

    /** Upload ACK — removes the `n` oldest points. */
    fun ack(n: Int) {
        synchronized(lock) {
            repeat(n) { queue.removeFirstOrNull() }
        }
    }

    override suspend fun size(): Int = currentSize()

    fun currentSize(): Int = synchronized(lock) { queue.size }

    companion object {
        private const val TAG = "TrackingStore"
        /** Queue cap: ~8h route at 1 point/20s fits comfortably; beyond that, drop oldest. */
        private const val CAPACITY = 1000
    }
}
