package br.com.entregalocal.motoboy.tracking

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.ActivityRecognitionResult
import com.google.android.gms.location.DetectedActivity

/**
 * Receives ActivityRecognition updates (PendingIntent registered by
 * [TrackingForegroundService], sampled every 30 s) and translates
 * [DetectedActivity] into MotionDetected(true/false) for the policy — this
 * is "activity recognition first" from §5: the nearly-free accelerometer decides
 * whether GPS turns on.
 *
 * Translation rule (courier): vehicle/bicycle/on-foot = moving; STILL/UNKNOWN
 * only become "stopped" when PROLONGED — high confidence across two
 * consecutive readings (~60 s), so GPS isn't killed at a traffic light. The
 * briefing's "MOVING" does not exist as a DetectedActivity constant; that case
 * is covered by IN_VEHICLE/ON_BICYCLE/ON_FOOT(+RUNNING/WALKING).
 */
class ActivityReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val result = ActivityRecognitionResult.extractResult(intent) ?: return
        val activity = result.mostProbableActivity ?: return
        val moving = translate(activity) ?: return // null = inconclusive (TILTING etc.)

        if (!TrackingBus.state.value.shiftActive) return // dead service = shift ended

        context.startService(
            Intent(context, TrackingForegroundService::class.java)
                .setAction(TrackingForegroundService.ACTION_MOTION_EVENT)
                .putExtra(TrackingForegroundService.EXTRA_MOVING, moving),
        )
    }

    private fun translate(activity: DetectedActivity): Boolean? {
        return when (activity.type) {
            DetectedActivity.IN_VEHICLE,
            DetectedActivity.ON_BICYCLE,
            DetectedActivity.ON_FOOT,
            DetectedActivity.RUNNING,
            DetectedActivity.WALKING,
            -> true

            DetectedActivity.STILL, DetectedActivity.UNKNOWN ->
                // "prolonged": confidence >= 75 for two consecutive readings
                if (activity.confidence >= STILL_CONFIDENCE_THRESHOLD && ++consecutiveStillReadings >= 2) {
                    consecutiveStillReadings = 0
                    false
                } else {
                    null
                }

            else -> null // TILTING / unknown types: keep current state
        }.also { if (it == true) consecutiveStillReadings = 0 }
    }

    companion object {
        const val ACTION_ACTIVITY = "br.com.entregalocal.motoboy.tracking.ACTIVITY_EVENT"

        private const val STILL_CONFIDENCE_THRESHOLD = 75

        /** Receivers are recreated on every delivery — the counter must live in the process. */
        private var consecutiveStillReadings = 0
    }
}
