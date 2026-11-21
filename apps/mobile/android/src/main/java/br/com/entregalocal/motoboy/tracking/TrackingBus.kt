package br.com.entregalocal.motoboy.tracking

import br.com.entregalocal.shared.TrackingState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Estado observável da UI do rastreio.
 *
 * `estado`/`emReserva`/`aoVivoAteMs` vêm direto da [br.com.entregalocal.shared.TrackingPolicy]
 * rodando no serviço; `log` carrega os últimos eventos aplicados e os comandos que
 * a policy emitiu (útil para conferir a máquina de estados em campo).
 */
data class TrackingUiState(
    val jornadaAtiva: Boolean = false,
    val estado: TrackingState = TrackingState.PARADO,
    val emReserva: Boolean = false,
    /** fração 0..1 lida do BatteryManager; null antes da primeira leitura */
    val bateria: Float? = null,
    val pontosNaFila: Int = 0,
    /** TTL do ao_vivo em epoch-ms (0 = sem ao_vivo ativo) */
    val aoVivoAteMs: Long = 0,
    val log: List<String> = emptyList(),
)

/**
 * Ponte serviço → UI, sem framework de DI: o [TrackingForegroundService] é o
 * único escritor; a Activity só coleta (`collectAsState`). Singleton de processo.
 */
object TrackingBus {
    private const val LOG_MAX = 40
    private val formatoHora = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault())

    private val _state = MutableStateFlow(TrackingUiState())
    val state: StateFlow<TrackingUiState> = _state.asStateFlow()

    fun publicar(mudanca: (TrackingUiState) -> TrackingUiState) = _state.update(mudanca)

    /** Acrescenta uma linha no topo do log (sem coordenadas — LGPD §5). */
    fun log(linha: String) {
        publicar { atual ->
            atual.copy(log = (listOf("${formatoHora.format(Instant.now())}  $linha") + atual.log).take(LOG_MAX))
        }
    }
}
