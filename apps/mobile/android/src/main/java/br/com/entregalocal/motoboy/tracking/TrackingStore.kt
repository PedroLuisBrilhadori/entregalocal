package br.com.entregalocal.motoboy.tracking

import android.util.Log
import br.com.entregalocal.shared.ApiClient
import br.com.entregalocal.shared.PontoTelemetria

/**
 * Fila em memória dos pontos de telemetria, thread-safe (synchronized +
 * ArrayDeque). Implementa a semântica do [ApiClient.PointStore] do shared:
 *
 *  - [add]/[adicionar] — enfileira no fim; fila cheia descarta o MAIS ANTIGO
 *    (com warn no logcat — o upload em voo nunca perde ponto novo).
 *  - [take]/[espiar] — PEEK: devolve os `max` mais antigos SEM remover.
 *  - [clear]/[confirmar] — ACK: remove os `n` mais antigos, só após upload
 *    bem-sucedido. É o peek+ack que garante "em falha, pontos ficam na fila".
 *  - [size]/[tamanho] — comprimento atual.
 *
 * TODO(fase 2): trocar por SQLDelight (sobrevive a kill do processo) mantendo
 * a interface PointStore — o serviço não muda.
 */
class TrackingStore : ApiClient.PointStore {

    private val fila = ArrayDeque<PontoTelemetria>()
    private val trava = Any()

    override suspend fun add(ponto: PontoTelemetria) = adicionar(ponto)

    fun adicionar(ponto: PontoTelemetria) {
        synchronized(trava) {
            if (fila.size >= CAPACIDADE) {
                val descartado = fila.removeFirst()
                // sem coordenadas no log — LGPD (concepção §5)
                Log.w(TAG, "fila cheia ($CAPACIDADE) — ponto mais antigo descartado (capturadoEm=${descartado.capturadoEm})")
            }
            fila.addLast(ponto)
        }
    }

    override suspend fun take(max: Int): List<PontoTelemetria> = espiar(max)

    /** PEEK — os mais antigos primeiro, sem remover da fila. */
    fun espiar(max: Int): List<PontoTelemetria> = synchronized(trava) {
        if (fila.size <= max) fila.toList() else (0 until max).map { fila[it] }
    }

    override suspend fun clear(n: Int) = confirmar(n)

    /** ACK do upload — remove os `n` mais antigos. */
    fun confirmar(n: Int) {
        synchronized(trava) {
            repeat(n) { fila.removeFirstOrNull() }
        }
    }

    override suspend fun size(): Int = tamanho()

    fun tamanho(): Int = synchronized(trava) { fila.size }

    companion object {
        private const val TAG = "TrackingStore"
        /** Cap da fila: ~8h de rota a 1 ponto/20s caberia folgado; passou disso, descarta antigo. */
        private const val CAPACIDADE = 1000
    }
}
