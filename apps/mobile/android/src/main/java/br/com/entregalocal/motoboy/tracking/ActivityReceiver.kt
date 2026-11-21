package br.com.entregalocal.motoboy.tracking

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.ActivityRecognitionResult
import com.google.android.gms.location.DetectedActivity

/**
 * Recebe as atualizações de ActivityRecognition (PendingIntent registrado pelo
 * [TrackingForegroundService], leitura a cada 30 s) e traduz o
 * [DetectedActivity] em MovimentoDetectado(true/false) para a policy — é o
 * "activity recognition primeiro" do §5: acelerômetro ~grátis decide se o GPS
 * liga.
 *
 * Regra de tradução (motoboy): veículo/bicicleta/a pé = movendo; STILL/UNKNOWN
 * só viram "parou" quando PROLONGADO — confiança alta em duas leituras
 * seguidas (~60 s), para não matar o GPS num solavante do sinal. O
 * "MOVING" do briefing não existe como constante de DetectedActivity; o caso
 * está coberto por IN_VEHICLE/ON_BICYCLE/ON_FOOT(+RUNNING/WALKING).
 */
class ActivityReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val resultado = ActivityRecognitionResult.extractResult(intent) ?: return
        val atividade = resultado.mostProbableActivity ?: return
        val movendo = traduzir(atividade) ?: return // null = inconclusivo (TILTING etc.)

        if (!TrackingBus.state.value.jornadaAtiva) return // serviço morto = jornada acabou

        context.startService(
            Intent(context, TrackingForegroundService::class.java)
                .setAction(TrackingForegroundService.ACAO_EVENTO_MOVIMENTO)
                .putExtra(TrackingForegroundService.EXTRA_MOVENDO, movendo),
        )
    }

    private fun traduzir(a: DetectedActivity): Boolean? {
        return when (a.type) {
            DetectedActivity.IN_VEHICLE,
            DetectedActivity.ON_BICYCLE,
            DetectedActivity.ON_FOOT,
            DetectedActivity.RUNNING,
            DetectedActivity.WALKING,
            -> true

            DetectedActivity.STILL, DetectedActivity.UNKNOWN ->
                // "prolongado": confiança >= 75 por duas leituras consecutivas
                if (a.confidence >= CONFIANCA_PARADO && ++paradasSeguidas >= 2) {
                    paradasSeguidas = 0
                    false
                } else {
                    null
                }

            else -> null // TILTING / tipos desconhecidos: mantém o estado atual
        }.also { if (it == true) paradasSeguidas = 0 }
    }

    companion object {
        const val ACAO_ACTIVITY = "br.com.entregalocal.motoboy.tracking.ACTIVITY_EVENT"

        private const val CONFIANCA_PARADO = 75

        /** Receivers são recriados a cada entrega — o contador precisa viver no processo. */
        private var paradasSeguidas = 0
    }
}
