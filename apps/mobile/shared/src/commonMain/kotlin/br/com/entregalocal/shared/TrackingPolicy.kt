package br.com.entregalocal.shared

/**
 * Tracking states (docs/concepcao.md §5). Core principle: battery is drained
 * by active GPS + radio + wake locks — the policy eliminates all three while
 * preserving what the product needs.
 *
 * PARADO        0 GPS (geofence handles arrival)
 * EM_MOVIMENTO  1 point / 20 s (fused, balanced — 1 point every ~170-330 m at 30-60 km/h)
 * AO_VIVO       1 point / 5 s, only while a viewer is watching (renewable TTL)
 * RESERVA       battery < 20%: 1 point / 60 s
 */
enum class TrackingState { PARADO, EM_MOVIMENTO, AO_VIVO, RESERVA }

/** Accuracy requested from provider (fused): BALANCED saves fine GPS; HIGH only in live mode. */
enum class GpsAccuracy { BALANCED, HIGH }

data class TrackingConfig(
    val timeIntervalS: Long,
    val accuracy: GpsAccuracy,
    /** points upload immediately (live mode), without waiting for the periodic batch */
    val uploadImediato: Boolean = false,
)

/** GPS configuration per state — single source of truth for sampling rates. */
val TRACKING_CONFIGS: Map<TrackingState, TrackingConfig> = mapOf(
    TrackingState.EM_MOVIMENTO to TrackingConfig(20, GpsAccuracy.BALANCED),
    TrackingState.AO_VIVO to TrackingConfig(5, GpsAccuracy.HIGH, uploadImediato = true),
    TrackingState.RESERVA to TrackingConfig(60, GpsAccuracy.BALANCED),
    // PARADO has no config: GPS is off
)

const val BATTERY_RESERVE_THRESHOLD = 0.20f

/** Events arriving from the platform (native) for the policy to decide on. */
sealed interface TrackingEvent {
    data object JornadaIniciada : TrackingEvent
    data object JornadaEncerrada : TrackingEvent

    /** ActivityRecognition (accelerometer, ~free): vehicle is moving / stopped. */
    data class MovimentoDetectado(val movendo: Boolean) : TrackingEvent

    /** Geofence (~100 m radius) fired by the OS — zero polling. */
    data object ChegouNaParada : TrackingEvent
    data object SaiuDaParada : TrackingEvent

    /** Dashboard/customer link requested live mode; host fires [AoVivoExpirou] at TTL end. */
    data class AoVivoSolicitado(val ttlMs: Long) : TrackingEvent
    data object AoVivoExpirou : TrackingEvent

    /** 0..1 — host reports on each relevant reading (charging, wake, event). */
    data class NivelBateria(val nivel: Float) : TrackingEvent
}

/** Commands emitted by the policy for the native layer to execute. */
sealed interface TrackingCommand {
    data class LigarGps(val config: TrackingConfig) : TrackingCommand
    data object DesligarGps : TrackingCommand

    /** Early queue flush (key transitions); the 2–5 min periodic batch is owned by the host. */
    data class EnviarBatch(val motivo: String) : TrackingCommand
}

/**
 * Battery-saving tracking policy — PURE (no platform, no clock, no IO).
 * Receives events, emits commands. Runs identically on Android and iOS via KMP;
 * tested once in commonTest (docs/decisao-mobile-kmp.md).
 *
 * Thread-safety: the host must serialize calls to [onEvent] (single actor /
 * confine to a service thread). The policy spawns no threads.
 */
class TrackingPolicy(
    private val bateriaReserva: Float = BATTERY_RESERVE_THRESHOLD,
) {
    var estado: TrackingState = TrackingState.PARADO
        private set
    var emReserva: Boolean = false
        private set

    private var ultimoMovendo = false
    private var estadoSemLive = TrackingState.PARADO // state to return to when live mode expires

    /** Live mode TTL in epoch-ms; 0 when no live mode is active. */
    var aoVivoAteMs: Long = 0
        private set

    fun onEvent(event: TrackingEvent, agoraMs: Long): List<TrackingCommand> = when (event) {
        is TrackingEvent.JornadaIniciada -> iniciarJornada()
        is TrackingEvent.JornadaEncerrada -> encerrarJornada()
        is TrackingEvent.MovimentoDetectado -> movimento(event.movendo)
        is TrackingEvent.ChegouNaParada -> chegouNaParada()
        is TrackingEvent.SaiuDaParada -> saiuDaParada()
        is TrackingEvent.AoVivoSolicitado -> aoVivo(event.ttlMs, agoraMs)
        is TrackingEvent.AoVivoExpirou -> liveExpirou(agoraMs)
        is TrackingEvent.NivelBateria -> bateria(event.nivel)
    }

    private fun irPara(novo: TrackingState, motivo: String): List<TrackingCommand> {
        val anterior = estado
        estado = novo
        val cmds = mutableListOf<TrackingCommand>()
        val config = TRACKING_CONFIGS[novo]
        if (config != null) {
            cmds += TrackingCommand.LigarGps(config)
        } else {
            cmds += TrackingCommand.DesligarGps
        }
        // early upload when lifecycle phase changes (not on every point)
        if (anterior != novo && novo == TrackingState.PARADO && anterior != TrackingState.PARADO) {
            cmds += TrackingCommand.EnviarBatch(motivo)
        }
        return cmds
    }

    private fun iniciarJornada() = irPara(TrackingState.PARADO, "jornada_iniciada")
        .let { cmds ->
            // shift start clears stale live/state from previous runs
            aoVivoAteMs = 0
            cmds
        }

    private fun encerrarJornada(): List<TrackingCommand> {
        ultimoMovendo = false
        aoVivoAteMs = 0
        return irPara(TrackingState.PARADO, "jornada_encerrada") + TrackingCommand.EnviarBatch("jornada_encerrada")
    }

    private fun movimento(movendo: Boolean): List<TrackingCommand> {
        ultimoMovendo = movendo
        if (!movendo) {
            return if (estado == TrackingState.EM_MOVIMENTO) {
                // activity says stopped: GPS off, geofence/activity will re-enable
                irPara(TrackingState.PARADO, "veiculo_parado")
            } else emptyList()
        }
        return when {
            estado == TrackingState.AO_VIVO -> emptyList() // already at max rate (or reserve)
            emReserva -> irPara(TrackingState.RESERVA, "movimento_em_reserva")
            else -> irPara(TrackingState.EM_MOVIMENTO, "movimento_detectado")
        }
    }

    private fun chegouNaParada(): List<TrackingCommand> {
        ultimoMovendo = false
        aoVivoAteMs = 0 // arrived: live mode no longer makes sense
        return if (estado == TrackingState.PARADO) {
            listOf(TrackingCommand.EnviarBatch("chegada_geofence"))
        } else {
            irPara(TrackingState.PARADO, "chegada_geofence")
        }
    }

    private fun saiuDaParada(): List<TrackingCommand> = movimento(true)

    private fun aoVivo(ttlMs: Long, agoraMs: Long): List<TrackingCommand> {
        if (estado != TrackingState.AO_VIVO) estadoSemLive = if (emReserva) TrackingState.RESERVA else estado
        aoVivoAteMs = agoraMs + ttlMs
        return if (emReserva) {
            // reserve takes precedence over live: battery is a tier-0 requirement
            emptyList()
        } else {
            irPara(TrackingState.AO_VIVO, "ao_vivo_solicitado")
        }
    }

    private fun liveExpirou(agoraMs: Long): List<TrackingCommand> {
        if (estado != TrackingState.AO_VIVO || agoraMs < aoVivoAteMs) return emptyList()
        aoVivoAteMs = 0
        return irPara(estadoSemLive, "ao_vivo_expirou")
    }

    private fun bateria(nivel: Float): List<TrackingCommand> {
        val novaReserva = nivel < bateriaReserva
        if (novaReserva == emReserva) return emptyList()
        emReserva = novaReserva
        return if (novaReserva) {
            irPara(TrackingState.RESERVA, "bateria_reserva") + TrackingCommand.EnviarBatch("bateria_reserva")
        } else {
            // recovered: fall back to the last known motion state
            if (ultimoMovendo && estado != TrackingState.AO_VIVO) {
                irPara(TrackingState.EM_MOVIMENTO, "bateria_recuperada")
            } else if (estado == TrackingState.RESERVA) {
                irPara(TrackingState.PARADO, "bateria_recuperada")
            } else emptyList()
        }
    }
}
