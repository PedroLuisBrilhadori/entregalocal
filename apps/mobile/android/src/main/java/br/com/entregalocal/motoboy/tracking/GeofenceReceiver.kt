package br.com.entregalocal.motoboy.tracking

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent

/**
 * Receives stop geofence triggers (PendingIntent registered by
 * [TrackingForegroundService]) and forwards them as events to the service via
 * startService with an explicit intent — the app is "in the foreground" for
 * background-start purposes because the foreground service itself is active.
 *
 * ENTER and DWELL both map to ChegouNaParada (dwell = confirmed stop after the
 * loitering delay); duplicate ENTER+DWELL is harmless: when already in PARADO,
 * the policy just re-fires EnviarBatch("chegada_geofence"), which hits either an
 * empty queue or the upload mutex.
 */
class GeofenceReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val evento = GeofencingEvent.fromIntent(intent) ?: return
        if (evento.hasError()) {
            TrackingBus.log("geofence error code=${evento.errorCode}")
            return
        }
        val acao = when (evento.geofenceTransition) {
            Geofence.GEOFENCE_TRANSITION_ENTER,
            Geofence.GEOFENCE_TRANSITION_DWELL,
            -> TrackingForegroundService.ACAO_EVENTO_CHEGOU

            Geofence.GEOFENCE_TRANSITION_EXIT -> TrackingForegroundService.ACAO_EVENTO_SAIU
            else -> return
        }
        // Dead service = shift ended (geofences should already be removed):
        // discard instead of spawning an orphaned service in the background.
        if (!TrackingBus.state.value.jornadaAtiva) return

        val ids = evento.triggeringGeofences?.joinToString { it.requestId } ?: "?"
        TrackingBus.log("geofence[$ids] → ${if (acao == TrackingForegroundService.ACAO_EVENTO_CHEGOU) "arrived" else "exited"}")

        context.startService(
            Intent(context, TrackingForegroundService::class.java).setAction(acao),
        )
    }

    companion object {
        const val ACAO_GEOFENCE = "br.com.entregalocal.motoboy.tracking.GEOFENCE_EVENT"
    }
}
