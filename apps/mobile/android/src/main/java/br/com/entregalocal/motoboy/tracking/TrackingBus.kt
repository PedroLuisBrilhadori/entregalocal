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
 * Observable UI state for tracking.
 *
 * `estado`/`emReserva`/`aoVivoAteMs` come straight from
 * [br.com.entregalocal.shared.TrackingPolicy] running in the service; `log`
 * holds the latest applied events and the commands emitted by the policy
 * (useful for verifying the state machine in the field).
 */
data class TrackingUiState(
    val jornadaAtiva: Boolean = false,
    val estado: TrackingState = TrackingState.PARADO,
    val emReserva: Boolean = false,
    /** 0..1 fraction read from BatteryManager; null before the first reading */
    val bateria: Float? = null,
    val pontosNaFila: Int = 0,
    /** live mode TTL in epoch-ms (0 = no active live mode) */
    val aoVivoAteMs: Long = 0,
    val log: List<String> = emptyList(),
)

/**
 * Service → UI bridge, without a DI framework: [TrackingForegroundService] is
 * the sole writer; the Activity only collects (`collectAsState`). Process singleton.
 */
object TrackingBus {
    private const val LOG_MAX = 40
    private val formatoHora = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault())

    private val _state = MutableStateFlow(TrackingUiState())
    val state: StateFlow<TrackingUiState> = _state.asStateFlow()

    fun publicar(mudanca: (TrackingUiState) -> TrackingUiState) = _state.update(mudanca)

    /** Prepends a line at the top of the log (no coordinates — LGPD §5). */
    fun log(linha: String) {
        publicar { atual ->
            atual.copy(log = (listOf("${formatoHora.format(Instant.now())}  $linha") + atual.log).take(LOG_MAX))
        }
    }
}
