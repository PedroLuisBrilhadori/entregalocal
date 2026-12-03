package br.com.entregalocal.shared

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * TrackingPolicyTest — proof that the state machine satisfies docs/architecture-concept.md §5.
 * Runs in commonTest (JVM + iOS) — same policy, two OSes.
 */
class TrackingPolicyTest {

    private fun policy() = TrackingPolicy()

    @Test
    fun `shift starts STOPPED with GPS turned off`() {
        val p = policy()
        val cmds = p.onEvent(TrackingEvent.ShiftStarted, nowMs = 0)
        assertEquals(TrackingState.STOPPED, p.state)
        assertTrue(cmds.any { it == TrackingCommand.DisableGps })
    }

    @Test
    fun `motion turns GPS on at 20s balanced`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, nowMs = 0)
        val cmds = p.onEvent(TrackingEvent.MotionDetected(true), nowMs = 1_000)
        assertEquals(TrackingState.MOVING, p.state)
        val enable = cmds.filterIsInstance<TrackingCommand.EnableGps>().single()
        assertEquals(20, enable.config.timeIntervalS)
        assertEquals(GpsAccuracy.BALANCED, enable.config.accuracy)
    }

    @Test
    fun `stopped vehicle turns GPS off and sends batch`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.MotionDetected(false), nowMs = 120_000)
        assertEquals(TrackingState.STOPPED, p.state)
        assertTrue(cmds.any { it == TrackingCommand.DisableGps })
        assertTrue(cmds.any { it is TrackingCommand.SendBatch })
    }

    @Test
    fun `geofence arrival turns GPS off and sends batch`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.ArrivedAtStop, nowMs = 300_000)
        assertEquals(TrackingState.STOPPED, p.state)
        assertTrue(cmds.any { it == TrackingCommand.DisableGps })
        assertTrue(cmds.any { (it as? TrackingCommand.SendBatch)?.reason == "geofence_arrival" })
    }

    @Test
    fun `live mode uses 5s HIGH and restores previous state when expired`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        val cmdsLive = p.onEvent(TrackingEvent.LiveRequested(ttlMs = 90_000), nowMs = 2_000)
        assertEquals(TrackingState.LIVE, p.state)
        val enable = cmdsLive.filterIsInstance<TrackingCommand.EnableGps>().single()
        assertEquals(5, enable.config.timeIntervalS)
        assertEquals(GpsAccuracy.HIGH, enable.config.accuracy)
        assertTrue(enable.config.immediateUpload)

        p.onEvent(TrackingEvent.LiveExpired, nowMs = 92_000)
        assertEquals(TrackingState.MOVING, p.state)
    }

    @Test
    fun `live mode expired while stopped returns to stopped without GPS`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.LiveRequested(ttlMs = 90_000), nowMs = 1_000)
        val cmds = p.onEvent(TrackingEvent.LiveExpired, nowMs = 91_000)
        assertEquals(TrackingState.STOPPED, p.state)
        assertTrue(cmds.any { it == TrackingCommand.DisableGps })
    }

    @Test
    fun `expiration before TTL is ignored`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        p.onEvent(TrackingEvent.LiveRequested(ttlMs = 90_000), nowMs = 2_000)
        val cmds = p.onEvent(TrackingEvent.LiveExpired, nowMs = 30_000) // too early
        assertEquals(TrackingState.LIVE, p.state)
        assertTrue(cmds.isEmpty())
    }

    @Test
    fun `battery below 20% enters reserve at 60s rate even while moving`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.BatteryLevel(0.15f), nowMs = 2_000)
        assertEquals(TrackingState.RESERVE, p.state)
        val enable = cmds.filterIsInstance<TrackingCommand.EnableGps>().single()
        assertEquals(60, enable.config.timeIntervalS)
    }

    @Test
    fun `reserve takes precedence over live mode`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        p.onEvent(TrackingEvent.LiveRequested(ttlMs = 90_000), nowMs = 2_000)
        val cmds = p.onEvent(TrackingEvent.BatteryLevel(0.10f), nowMs = 3_000)
        assertEquals(TrackingState.RESERVE, p.state)
        val enable = cmds.filterIsInstance<TrackingCommand.EnableGps>().single()
        assertEquals(60, enable.config.timeIntervalS)
    }

    @Test
    fun `recovered battery while moving returns to 20s`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        p.onEvent(TrackingEvent.BatteryLevel(0.15f), 2_000)
        val cmds = p.onEvent(TrackingEvent.BatteryLevel(0.60f), nowMs = 60_000)
        assertEquals(TrackingState.MOVING, p.state)
        val enable = cmds.filterIsInstance<TrackingCommand.EnableGps>().single()
        assertEquals(20, enable.config.timeIntervalS)
    }

    @Test
    fun `ended shift stops everything and runs final upload`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.ShiftEnded, nowMs = 8 * 3_600_000)
        assertEquals(TrackingState.STOPPED, p.state)
        assertTrue(cmds.any { it == TrackingCommand.DisableGps })
        assertTrue(cmds.any { (it as? TrackingCommand.SendBatch)?.reason == "shift_ended" })
    }

    @Test
    fun `exiting stop re-enables motion GPS`() {
        val p = policy()
        p.onEvent(TrackingEvent.ShiftStarted, 0)
        p.onEvent(TrackingEvent.MotionDetected(true), 1_000)
        p.onEvent(TrackingEvent.ArrivedAtStop, 300_000)
        val cmds = p.onEvent(TrackingEvent.DepartedStop, nowMs = 600_000)
        assertEquals(TrackingState.MOVING, p.state)
        assertTrue(cmds.any { it is TrackingCommand.EnableGps })
    }
}
