package br.com.entregalocal.shared

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * TrackingPolicyTest — proof that the state machine satisfies concepcao §5.
 * Runs in commonTest (JVM + iOS) — same policy, two OSes.
 */
class TrackingPolicyTest {

    private fun policy() = TrackingPolicy()

    @Test
    fun `shift starts PARADO with GPS turned off`() {
        val p = policy()
        val cmds = p.onEvent(TrackingEvent.JornadaIniciada, agoraMs = 0)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
    }

    @Test
    fun `motion turns GPS on at 20s balanced`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, agoraMs = 0)
        val cmds = p.onEvent(TrackingEvent.MovimentoDetectado(true), agoraMs = 1_000)
        assertEquals(TrackingState.EM_MOVIMENTO, p.estado)
        val ligar = cmds.filterIsInstance<TrackingCommand.LigarGps>().single()
        assertEquals(20, ligar.config.timeIntervalS)
        assertEquals(GpsAccuracy.BALANCED, ligar.config.accuracy)
    }

    @Test
    fun `stopped vehicle turns GPS off and sends batch`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.MovimentoDetectado(false), agoraMs = 120_000)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
        assertTrue(cmds.any { it is TrackingCommand.EnviarBatch })
    }

    @Test
    fun `geofence arrival turns GPS off and sends batch`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.ChegouNaParada, agoraMs = 300_000)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
        assertTrue(cmds.any { (it as? TrackingCommand.EnviarBatch)?.motivo == "chegada_geofence" })
    }

    @Test
    fun `live mode uses 5s HIGH and restores previous state when expired`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmdsLive = p.onEvent(TrackingEvent.AoVivoSolicitado(ttlMs = 90_000), agoraMs = 2_000)
        assertEquals(TrackingState.AO_VIVO, p.estado)
        val ligar = cmdsLive.filterIsInstance<TrackingCommand.LigarGps>().single()
        assertEquals(5, ligar.config.timeIntervalS)
        assertEquals(GpsAccuracy.HIGH, ligar.config.accuracy)
        assertTrue(ligar.config.uploadImediato)

        p.onEvent(TrackingEvent.AoVivoExpirou, agoraMs = 92_000)
        assertEquals(TrackingState.EM_MOVIMENTO, p.estado)
    }

    @Test
    fun `live mode expired while stopped returns to stopped without GPS`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.AoVivoSolicitado(ttlMs = 90_000), agoraMs = 1_000)
        val cmds = p.onEvent(TrackingEvent.AoVivoExpirou, agoraMs = 91_000)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
    }

    @Test
    fun `expiration before TTL is ignored`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        p.onEvent(TrackingEvent.AoVivoSolicitado(ttlMs = 90_000), agoraMs = 2_000)
        val cmds = p.onEvent(TrackingEvent.AoVivoExpirou, agoraMs = 30_000) // too early
        assertEquals(TrackingState.AO_VIVO, p.estado)
        assertTrue(cmds.isEmpty())
    }

    @Test
    fun `battery below 20% enters reserve at 60s rate even while moving`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.NivelBateria(0.15f), agoraMs = 2_000)
        assertEquals(TrackingState.RESERVA, p.estado)
        val ligar = cmds.filterIsInstance<TrackingCommand.LigarGps>().single()
        assertEquals(60, ligar.config.timeIntervalS)
    }

    @Test
    fun `reserve takes precedence over live mode`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        p.onEvent(TrackingEvent.AoVivoSolicitado(ttlMs = 90_000), agoraMs = 2_000)
        val cmds = p.onEvent(TrackingEvent.NivelBateria(0.10f), agoraMs = 3_000)
        assertEquals(TrackingState.RESERVA, p.estado)
        val ligar = cmds.filterIsInstance<TrackingCommand.LigarGps>().single()
        assertEquals(60, ligar.config.timeIntervalS)
    }

    @Test
    fun `recovered battery while moving returns to 20s`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        p.onEvent(TrackingEvent.NivelBateria(0.15f), 2_000)
        val cmds = p.onEvent(TrackingEvent.NivelBateria(0.60f), agoraMs = 60_000)
        assertEquals(TrackingState.EM_MOVIMENTO, p.estado)
        val ligar = cmds.filterIsInstance<TrackingCommand.LigarGps>().single()
        assertEquals(20, ligar.config.timeIntervalS)
    }

    @Test
    fun `ended shift stops everything and runs final upload`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.JornadaEncerrada, agoraMs = 8 * 3_600_000)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
        assertTrue(cmds.any { (it as? TrackingCommand.EnviarBatch)?.motivo == "jornada_encerrada" })
    }

    @Test
    fun `exiting stop re-enables motion GPS`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        p.onEvent(TrackingEvent.ChegouNaParada, 300_000)
        val cmds = p.onEvent(TrackingEvent.SaiuDaParada, agoraMs = 600_000)
        assertEquals(TrackingState.EM_MOVIMENTO, p.estado)
        assertTrue(cmds.any { it is TrackingCommand.LigarGps })
    }
}
