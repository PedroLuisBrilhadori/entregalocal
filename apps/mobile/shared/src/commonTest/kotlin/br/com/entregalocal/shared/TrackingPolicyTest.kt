package br.com.entregalocal.shared

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * TrackingPolicyTest — a prova de que a máquina de estados cumpre a
 * concepção §5. Roda em commonTest (JVM + iOS) — mesma política, dois SOs.
 */
class TrackingPolicyTest {

    private fun policy() = TrackingPolicy()

    @Test
    fun `jornada inicia PARADO com GPS desligado`() {
        val p = policy()
        val cmds = p.onEvent(TrackingEvent.JornadaIniciada, agoraMs = 0)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
    }

    @Test
    fun `movimento liga GPS em 20s balanced`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, agoraMs = 0)
        val cmds = p.onEvent(TrackingEvent.MovimentoDetectado(true), agoraMs = 1_000)
        assertEquals(TrackingState.EM_MOVIMENTO, p.estado)
        val ligar = cmds.filterIsInstance<TrackingCommand.LigarGps>().single()
        assertEquals(20, ligar.config.timeIntervalS)
        assertEquals(GpsAccuracy.BALANCED, ligar.config.accuracy)
    }

    @Test
    fun `veiculo parado desliga GPS e envia batch`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.MovimentoDetectado(false), agoraMs = 120_000)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
        assertTrue(cmds.any { it is TrackingCommand.EnviarBatch })
    }

    @Test
    fun `chegada por geofence desliga GPS e envia batch`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.ChegouNaParada, agoraMs = 300_000)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
        assertTrue(cmds.any { (it as? TrackingCommand.EnviarBatch)?.motivo == "chegada_geofence" })
    }

    @Test
    fun `ao vivo usa 5s HIGH e volta ao estado anterior quando expira`() {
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
    fun `ao vivo expirado em parado volta ao parado sem GPS`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.AoVivoSolicitado(ttlMs = 90_000), agoraMs = 1_000)
        val cmds = p.onEvent(TrackingEvent.AoVivoExpirou, agoraMs = 91_000)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
    }

    @Test
    fun `expiracao antes do TTL e ignorada`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        p.onEvent(TrackingEvent.AoVivoSolicitado(ttlMs = 90_000), agoraMs = 2_000)
        val cmds = p.onEvent(TrackingEvent.AoVivoExpirou, agoraMs = 30_000) // cedo demais
        assertEquals(TrackingState.AO_VIVO, p.estado)
        assertTrue(cmds.isEmpty())
    }

    @Test
    fun `bateria abaixo de 20% entra em reserva com taxa 60s mesmo movendo`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.NivelBateria(0.15f), agoraMs = 2_000)
        assertEquals(TrackingState.RESERVA, p.estado)
        val ligar = cmds.filterIsInstance<TrackingCommand.LigarGps>().single()
        assertEquals(60, ligar.config.timeIntervalS)
    }

    @Test
    fun `reserva prevalece sobre ao vivo`() {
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
    fun `bateria recuperada com movimento volta a 20s`() {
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
    fun `jornada encerrada para tudo e faz upload final`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        val cmds = p.onEvent(TrackingEvent.JornadaEncerrada, agoraMs = 8 * 3_600_000)
        assertEquals(TrackingState.PARADO, p.estado)
        assertTrue(cmds.any { it == TrackingCommand.DesligarGps })
        assertTrue(cmds.any { (it as? TrackingCommand.EnviarBatch)?.motivo == "jornada_encerrada" })
    }

    @Test
    fun `saiu da parada religa GPS de movimento`() {
        val p = policy()
        p.onEvent(TrackingEvent.JornadaIniciada, 0)
        p.onEvent(TrackingEvent.MovimentoDetectado(true), 1_000)
        p.onEvent(TrackingEvent.ChegouNaParada, 300_000)
        val cmds = p.onEvent(TrackingEvent.SaiuDaParada, agoraMs = 600_000)
        assertEquals(TrackingState.EM_MOVIMENTO, p.estado)
        assertTrue(cmds.any { it is TrackingCommand.LigarGps })
    }
}
