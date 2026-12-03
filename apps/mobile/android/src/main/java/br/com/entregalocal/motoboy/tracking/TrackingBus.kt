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
 * `state`/`inReserve`/`liveUntilMs` come straight from
 * [br.com.entregalocal.shared.TrackingPolicy] running in the service; `log`
 * holds the latest applied events and the commands emitted by the policy
 * (useful for verifying the state machine in the field).
 */
data class TrackingUiState(
    val shiftActive: Boolean = false,
    val state: TrackingState = TrackingState.STOPPED,
    val inReserve: Boolean = false,
    /** 0..1 fraction read from BatteryManager; null before the first reading */
    val battery: Float? = null,
    val pointsInQueue: Int = 0,
    /** live mode TTL in epoch-ms (0 = no active live mode) */
    val liveUntilMs: Long = 0,
    val log: List<String> = emptyList(),
)

/**
 * Service → UI bridge, without a DI framework: [TrackingForegroundService] is
 * the sole writer; the Activity only collects (`collectAsState`). Process singleton.
 */
object TrackingBus {
    private const val LOG_MAX = 40
    private val timeFormatter = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault())

    private val _state = MutableStateFlow(TrackingUiState())
    val state: StateFlow<TrackingUiState> = _state.asStateFlow()

    fun publish(update: (TrackingUiState) -> TrackingUiState) = _state.update(update)

    /** Prepends a line at the top of the log (no coordinates — LGPD §5). */
    fun log(line: String) {
        publish { current ->
            current.copy(log = (listOf("${timeFormatter.format(Instant.now())}  $line") + current.log).take(LOG_MAX))
        }
    }
}
