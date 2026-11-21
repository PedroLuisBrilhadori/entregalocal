package br.com.entregalocal.motoboy.tracking

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent

/**
 * Recebe os triggers de geofence das paradas (PendingIntent registrado pelo
 * [TrackingForegroundService]) e encaminha como evento para o serviço via
 * startService com intent explícito — o app está "em foreground" para fins de
 * background-start porque o próprio foreground service está ativo.
 *
 * ENTER e DWELL entram como ChegouNaParada (dwell = parada confirmada depois
 * do loitering delay); uma duplicidade ENTER+DWELL é inócua: a policy já em
 * PARADO só re-dispara o EnviarBatch("chegada_geofence"), que esbarra na fila
 * vazia ou no mutex de upload.
 */
class GeofenceReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val evento = GeofencingEvent.fromIntent(intent) ?: return
        if (evento.hasError()) {
            TrackingBus.log("geofence erro code=${evento.errorCode}")
            return
        }
        val acao = when (evento.geofenceTransition) {
            Geofence.GEOFENCE_TRANSITION_ENTER,
            Geofence.GEOFENCE_TRANSITION_DWELL,
            -> TrackingForegroundService.ACAO_EVENTO_CHEGOU

            Geofence.GEOFENCE_TRANSITION_EXIT -> TrackingForegroundService.ACAO_EVENTO_SAIU
            else -> return
        }
        // Serviço morto = jornada encerrada (geofences já teriam sido removidos):
        // descarta em vez de subir um service órfão em background.
        if (!TrackingBus.state.value.jornadaAtiva) return

        val ids = evento.triggeringGeofences?.joinToString { it.requestId } ?: "?"
        TrackingBus.log("geofence[$ids] → ${if (acao == TrackingForegroundService.ACAO_EVENTO_CHEGOU) "chegou" else "saiu"}")

        context.startService(
            Intent(context, TrackingForegroundService::class.java).setAction(acao),
        )
    }

    companion object {
        const val ACAO_GEOFENCE = "br.com.entregalocal.motoboy.tracking.GEOFENCE_EVENT"
    }
}
