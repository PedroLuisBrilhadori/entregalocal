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
 * ENTER and DWELL both map to ArrivedAtStop (dwell = confirmed stop after the
 * loitering delay); duplicate ENTER+DWELL is harmless: when already in STOPPED,
 * the policy just re-fires SendBatch("geofence_arrival"), which hits either an
 * empty queue or the upload mutex.
 */
class GeofenceReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val event = GeofencingEvent.fromIntent(intent) ?: return
        if (event.hasError()) {
            TrackingBus.log("geofence error code=${event.errorCode}")
            return
        }
        val action = when (event.geofenceTransition) {
            Geofence.GEOFENCE_TRANSITION_ENTER,
            Geofence.GEOFENCE_TRANSITION_DWELL,
            -> TrackingForegroundService.ACTION_ARRIVED_EVENT

            Geofence.GEOFENCE_TRANSITION_EXIT -> TrackingForegroundService.ACTION_DEPARTED_EVENT
            else -> return
        }
        // Dead service = shift ended (geofences should already be removed):
        // discard instead of spawning an orphaned service in the background.
        if (!TrackingBus.state.value.shiftActive) return

        val ids = event.triggeringGeofences?.joinToString { it.requestId } ?: "?"
        TrackingBus.log("geofence[$ids] → ${if (action == TrackingForegroundService.ACTION_ARRIVED_EVENT) "arrived" else "departed"}")

        context.startService(
            Intent(context, TrackingForegroundService::class.java).setAction(action),
        )
    }

    companion object {
        const val ACTION_GEOFENCE = "br.com.entregalocal.motoboy.tracking.GEOFENCE_EVENT"
    }
}
