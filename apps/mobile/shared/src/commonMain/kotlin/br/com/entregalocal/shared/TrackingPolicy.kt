package br.com.entregalocal.shared

/**
 * Tracking states (docs/architecture-concept.md §5). Core principle: battery is
 * drained by active GPS + radio + wake locks — the policy eliminates all three
 * while preserving what the product needs.
 *
 * STOPPED  0 GPS (geofence handles arrival)
 * MOVING   1 point / 20 s (fused, balanced — 1 point every ~170-330 m at 30-60 km/h)
 * LIVE     1 point / 5 s, only while a viewer is watching (renewable TTL)
 * RESERVE  battery < 20%: 1 point / 60 s
 */
enum class TrackingState { STOPPED, MOVING, LIVE, RESERVE }

/** Accuracy requested from provider (fused): BALANCED saves fine GPS; HIGH only in live mode. */
enum class GpsAccuracy { BALANCED, HIGH }

data class TrackingConfig(
    val timeIntervalS: Long,
    val accuracy: GpsAccuracy,
    /** points upload immediately (live mode), without waiting for the periodic batch */
    val immediateUpload: Boolean = false,
)

/** GPS configuration per state — single source of truth for sampling rates. */
val TRACKING_CONFIGS: Map<TrackingState, TrackingConfig> = mapOf(
    TrackingState.MOVING to TrackingConfig(20, GpsAccuracy.BALANCED),
    TrackingState.LIVE to TrackingConfig(5, GpsAccuracy.HIGH, immediateUpload = true),
    TrackingState.RESERVE to TrackingConfig(60, GpsAccuracy.BALANCED),
    // STOPPED has no config: GPS is off
)

const val BATTERY_RESERVE_THRESHOLD = 0.20f

/** Events arriving from the platform (native) for the policy to decide on. */
sealed interface TrackingEvent {
    data object ShiftStarted : TrackingEvent
    data object ShiftEnded : TrackingEvent

    /** ActivityRecognition (accelerometer, ~free): vehicle is moving / stopped. */
    data class MotionDetected(val moving: Boolean) : TrackingEvent

    /** Geofence (~100 m radius) fired by the OS — zero polling. */
    data object ArrivedAtStop : TrackingEvent
    data object DepartedStop : TrackingEvent

    /** Dashboard/customer link requested live mode; host fires [LiveExpired] at TTL end. */
    data class LiveRequested(val ttlMs: Long) : TrackingEvent
    data object LiveExpired : TrackingEvent

    /** 0..1 — host reports on each relevant reading (charging, wake, event). */
    data class BatteryLevel(val level: Float) : TrackingEvent
}

/** Commands emitted by the policy for the native layer to execute. */
sealed interface TrackingCommand {
    data class EnableGps(val config: TrackingConfig) : TrackingCommand
    data object DisableGps : TrackingCommand

    /** Early queue flush (key transitions); the 2–5 min periodic batch is owned by the host. */
    data class SendBatch(val reason: String) : TrackingCommand
}

/**
 * Battery-saving tracking policy — PURE (no platform, no clock, no IO).
 * Receives events, emits commands. Runs identically on Android and iOS via KMP;
 * tested once in commonTest (docs/mobile-kmp-decision.md).
 *
 * Thread-safety: the host must serialize calls to [onEvent] (single actor /
 * confine to a service thread). The policy spawns no threads.
 */
class TrackingPolicy(
    private val batteryReserveThreshold: Float = BATTERY_RESERVE_THRESHOLD,
) {
    var state: TrackingState = TrackingState.STOPPED
        private set
    var inReserve: Boolean = false
        private set

    private var lastMoving = false
    private var stateWithoutLive = TrackingState.STOPPED // state to return to when live mode expires

    /** Live mode TTL in epoch-ms; 0 when no live mode is active. */
    var liveUntilMs: Long = 0
        private set

    fun onEvent(event: TrackingEvent, nowMs: Long): List<TrackingCommand> = when (event) {
        is TrackingEvent.ShiftStarted -> startShift()
        is TrackingEvent.ShiftEnded -> endShift()
        is TrackingEvent.MotionDetected -> handleMotion(event.moving)
        is TrackingEvent.ArrivedAtStop -> arrivedAtStop()
        is TrackingEvent.DepartedStop -> departedStop()
        is TrackingEvent.LiveRequested -> enableLive(event.ttlMs, nowMs)
        is TrackingEvent.LiveExpired -> expireLive(nowMs)
        is TrackingEvent.BatteryLevel -> handleBattery(event.level)
    }

    private fun transitionTo(next: TrackingState, reason: String): List<TrackingCommand> {
        val previous = state
        state = next
        val cmds = mutableListOf<TrackingCommand>()
        val config = TRACKING_CONFIGS[next]
        if (config != null) {
            cmds += TrackingCommand.EnableGps(config)
        } else {
            cmds += TrackingCommand.DisableGps
        }
        // early upload when lifecycle phase changes (not on every point)
        if (previous != next && next == TrackingState.STOPPED && previous != TrackingState.STOPPED) {
            cmds += TrackingCommand.SendBatch(reason)
        }
        return cmds
    }

    private fun startShift() = transitionTo(TrackingState.STOPPED, "shift_started")
        .let { cmds ->
            // shift start clears stale live/state from previous runs
            liveUntilMs = 0
            cmds
        }

    private fun endShift(): List<TrackingCommand> {
        lastMoving = false
        liveUntilMs = 0
        return transitionTo(TrackingState.STOPPED, "shift_ended") + TrackingCommand.SendBatch("shift_ended")
    }

    private fun handleMotion(moving: Boolean): List<TrackingCommand> {
        lastMoving = moving
        if (!moving) {
            return if (state == TrackingState.MOVING) {
                // activity says stopped: GPS off, geofence/activity will re-enable
                transitionTo(TrackingState.STOPPED, "vehicle_stopped")
            } else emptyList()
        }
        return when {
            state == TrackingState.LIVE -> emptyList() // already at max rate (or reserve)
            inReserve -> transitionTo(TrackingState.RESERVE, "motion_in_reserve")
            else -> transitionTo(TrackingState.MOVING, "motion_detected")
        }
    }

    private fun arrivedAtStop(): List<TrackingCommand> {
        lastMoving = false
        liveUntilMs = 0 // arrived: live mode no longer makes sense
        return if (state == TrackingState.STOPPED) {
            listOf(TrackingCommand.SendBatch("geofence_arrival"))
        } else {
            transitionTo(TrackingState.STOPPED, "geofence_arrival")
        }
    }

    private fun departedStop(): List<TrackingCommand> = handleMotion(true)

    private fun enableLive(ttlMs: Long, nowMs: Long): List<TrackingCommand> {
        if (state != TrackingState.LIVE) stateWithoutLive = if (inReserve) TrackingState.RESERVE else state
        liveUntilMs = nowMs + ttlMs
        return if (inReserve) {
            // reserve takes precedence over live: battery is a tier-0 requirement
            emptyList()
        } else {
            transitionTo(TrackingState.LIVE, "live_requested")
        }
    }

    private fun expireLive(nowMs: Long): List<TrackingCommand> {
        if (state != TrackingState.LIVE || nowMs < liveUntilMs) return emptyList()
        liveUntilMs = 0
        return transitionTo(stateWithoutLive, "live_expired")
    }

    private fun handleBattery(level: Float): List<TrackingCommand> {
        val nextReserve = level < batteryReserveThreshold
        if (nextReserve == inReserve) return emptyList()
        inReserve = nextReserve
        return if (nextReserve) {
            transitionTo(TrackingState.RESERVE, "battery_reserve") + TrackingCommand.SendBatch("battery_reserve")
        } else {
            // recovered: fall back to the last known motion state
            if (lastMoving && state != TrackingState.LIVE) {
                transitionTo(TrackingState.MOVING, "battery_recovered")
            } else if (state == TrackingState.RESERVE) {
                transitionTo(TrackingState.STOPPED, "battery_recovered")
            } else emptyList()
        }
    }
}
