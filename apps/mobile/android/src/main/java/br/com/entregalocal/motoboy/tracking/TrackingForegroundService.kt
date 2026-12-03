package br.com.entregalocal.motoboy.tracking

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import br.com.entregalocal.shared.ApiClient
import br.com.entregalocal.shared.GpsAccuracy
import br.com.entregalocal.shared.TRACKING_CONFIGS
import br.com.entregalocal.shared.TelemetryPoint
import br.com.entregalocal.shared.TrackingCommand
import br.com.entregalocal.shared.TrackingConfig
import br.com.entregalocal.shared.TrackingEvent
import br.com.entregalocal.shared.TrackingPolicy
import br.com.entregalocal.shared.TrackingState
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityRecognitionClient
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Foreground service for REAL tracking (docs/architecture-concept.md §5 — battery is a
 * tier-0 requirement). No Hilt: plain service that EXECUTES [TrackingPolicy]
 * from shared KMP as the source of truth.
 *
 * Policy threading contract ("single actor"): ALL onEvent calls go through the
 * service's main thread — onStartCommand runs on it, receivers deliver on it,
 * the FusedLocation callback is registered on the main looper, and the TTL
 * timer uses a main Handler. Uploads run in coroutines (never touching policy).
 *
 * Battery: no manual wake locks (FusedLocation manages its own) and GPS only
 * stays on in states with a config (MOVING/LIVE/RESERVE) — the policy
 * enforces this; this service strictly obeys its commands and never bypasses it.
 */
class TrackingForegroundService : Service() {

    // ---- source of truth and collaborators ----

    private val policy = TrackingPolicy()
    private val store = TrackingStore()
    private val api = ApiClient() // TODO(config): baseUrl per environment (10.0.2.2 = emulator)
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val handler = Handler(Looper.getMainLooper())
    private val uploadMutex = Mutex()

    private val fusedClient by lazy { LocationServices.getFusedLocationProviderClient(this) }
    private val geofencingClient by lazy { LocationServices.getGeofencingClient(this) }
    private var activityClient: ActivityRecognitionClient? = null

    private var shiftActive = false
    private var uploadLoopJob: Job? = null
    private var lastBatteryLevel: Float? = null
    private var lastBatteryPct = -1

    // ---- OS trigger PendingIntents ----

    // MUTABLE (API 31+): the OS attaches extras when firing (geofence transition /
    // activity result). Compile-time inlined constant — safe pre-31.
    private val pendingIntentFlags: Int
        get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }

    private val geofencePendingIntent: PendingIntent by lazy {
        PendingIntent.getBroadcast(
            this,
            0,
            Intent(this, GeofenceReceiver::class.java).setAction(GeofenceReceiver.ACTION_GEOFENCE),
            pendingIntentFlags,
        )
    }

    private val activityPendingIntent: PendingIntent by lazy {
        PendingIntent.getBroadcast(
            this,
            0,
            Intent(this, ActivityReceiver::class.java).setAction(ActivityReceiver.ACTION_ACTIVITY),
            pendingIntentFlags,
        )
    }

    // ---- sensors ----

    /** FusedLocation callback (main looper): each fix becomes a TelemetryPoint in the queue. */
    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            val points = result.locations.map { loc ->
                TelemetryPoint(
                    lat = loc.latitude,
                    lon = loc.longitude,
                    speedKmh = if (loc.hasSpeed()) loc.speed * 3.6 else null,
                    accuracyM = if (loc.hasAccuracy()) loc.accuracy.toDouble() else null,
                    batteryLevel = lastBatteryLevel?.toDouble(),
                    state = policy.state.name,
                    capturedAt = loc.time, // fix epoch ms
                )
            }
            if (points.isEmpty()) return
            points.forEach { store.enqueue(it) }
            TrackingBus.log("+${points.size} point(s) [${policy.state.name}]") // no coordinates — LGPD
            if (TRACKING_CONFIGS[policy.state]?.immediateUpload == true) {
                triggerUpload("live_immediate_upload")
            } else {
                publishState()
            }
        }
    }

    /** Battery without polling: ACTION_BATTERY_CHANGED is sticky — arrives automatically on change. */
    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val i = intent ?: return
            if (i.action != Intent.ACTION_BATTERY_CHANGED) return
            val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            if (level < 0 || scale <= 0) return
            val fraction = level.toFloat() / scale
            val pct = (fraction * 100).toInt()
            if (pct == lastBatteryPct) return // fires spuriously (plug, voltage); only 1% changes matter
            lastBatteryPct = pct
            lastBatteryLevel = fraction
            applyEvent(TrackingEvent.BatteryLevel(fraction), "BatteryLevel($pct%)")
        }
    }

    /** Live TTL: policy revalidates the deadline when fired (renewal extended = no-op). */
    private val ttlRunnable = Runnable {
        applyIfShiftActive("LiveExpired(timer)") { TrackingEvent.LiveExpired }
    }

    // ---- lifecycle ----

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        // defensive reset: new instance = new state (process can outlive the service)
        TrackingBus.publish { it.copy(shiftActive = false, state = TrackingState.STOPPED, liveUntilMs = 0) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START_SHIFT -> startShift()
            ACTION_STOP_SHIFT -> endShift()
            ACTION_MOTION_EVENT -> {
                val moving = intent.getBooleanExtra(EXTRA_MOVING, false)
                applyIfShiftActive("MotionDetected($moving)") { TrackingEvent.MotionDetected(moving) }
            }

            ACTION_LIVE_EVENT -> {
                val ttl = intent.getLongExtra(EXTRA_TTL_MS, DEFAULT_LIVE_TTL_MS)
                applyIfShiftActive("LiveRequested(${ttl / 1000}s)") { TrackingEvent.LiveRequested(ttl) }
            }

            ACTION_ARRIVED_EVENT -> applyIfShiftActive("ArrivedAtStop(debug)") { TrackingEvent.ArrivedAtStop }
            ACTION_DEPARTED_EVENT -> applyIfShiftActive("DepartedStop(debug)") { TrackingEvent.DepartedStop }
        }
        // START_NOT_STICKY: if the OS kills it, the shift dies with it — the courier
        // relaunches via button (phase 2 can persist and resume).
        return START_NOT_STICKY
    }

    private fun startShift() {
        // foreground BEFORE any async work (5 s startForegroundService window)
        startAsForeground()
        if (shiftActive) return // duplicate START: idempotent
        shiftActive = true

        ContextCompat.registerReceiver(
            this,
            batteryReceiver,
            IntentFilter(Intent.ACTION_BATTERY_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED, // system broadcast: flag is ignored
        )
        armGeofences()
        startActivityRecognition()
        startUploadLoop()

        applyEvent(TrackingEvent.ShiftStarted, "ShiftStarted")
    }

    private fun endShift() {
        if (!shiftActive) {
            stopSelf()
            return
        }
        shiftActive = false // before event so apply does not recreate notification
        applyEvent(TrackingEvent.ShiftEnded, "ShiftEnded") // → final SendBatch
        disarmSensors()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        super.onDestroy()
        if (shiftActive) {
            // destroyed without explicit STOP (external stopService / kill): best-effort stop
            shiftActive = false
            applyEvent(TrackingEvent.ShiftEnded, "ShiftEnded(destroy)")
        }
        disarmSensors() // idempotent
        TrackingBus.publish { it.copy(shiftActive = false, liveUntilMs = 0) }
        // The final upload (ShiftEnded → SendBatch) may be in flight: the
        // scope outlives the service as a live object in the process for a grace
        // window and then cancels itself. Failure = points stay in queue (lost
        // only if the process dies — SQLDelight in phase 2 solves this on disk).
        serviceScope.launch {
            delay(FINAL_UPLOAD_GRACE_MS)
            serviceScope.cancel()
        }
    }

    /** Turns off EVERYTHING that drains battery; safe to call more than once. */
    private fun disarmSensors() {
        handler.removeCallbacksAndMessages(null) // kills the TTL timer
        fusedClient.removeLocationUpdates(locationCallback)
        geofencingClient.removeGeofences(geofencePendingIntent)
        activityClient?.removeActivityUpdates(activityPendingIntent)
        activityClient = null
        uploadLoopJob?.cancel()
        uploadLoopJob = null
        try {
            unregisterReceiver(batteryReceiver)
        } catch (_: IllegalArgumentException) {
            // already unregistered
        }
    }

    // ---- policy execution ----

    /** Applies an event to the policy (main thread) and executes the emitted commands. */
    private fun applyEvent(event: TrackingEvent, label: String) {
        val commands = policy.onEvent(event, System.currentTimeMillis())
        val actions = commands.joinToString(", ", transform = ::describeCommand).ifEmpty { "no commands" }
        TrackingBus.log("$label → $actions")
        commands.forEach(::executeCommand)
        rescheduleLiveTtl()
        publishState()
        updateNotification()
    }

    private fun applyIfShiftActive(label: String, event: () -> TrackingEvent) {
        if (!shiftActive) {
            TrackingBus.log("$label ignored — shift is not active")
            return
        }
        applyEvent(event(), label)
    }

    private fun executeCommand(command: TrackingCommand) {
        when (command) {
            is TrackingCommand.EnableGps -> enableGps(command.config)
            is TrackingCommand.DisableGps -> fusedClient.removeLocationUpdates(locationCallback)
            is TrackingCommand.SendBatch -> triggerUpload(command.reason)
        }
    }

    /**
     * (Re)configures FusedLocation at the state's rate. BALANCED saves fine
     * GPS; HIGH only in live mode. Always remove first — reconfiguring without
     * removing would leave two callbacks at different rates running (battery!).
     */
    @SuppressLint("MissingPermission") // explicit guard: permission may be revoked in flight
    private fun enableGps(config: TrackingConfig) {
        fusedClient.removeLocationUpdates(locationCallback)
        if (!hasLocationPermission()) {
            TrackingBus.log("NO location permission — GPS not enabled (revoked in flight?)")
            return
        }
        val priority = if (config.accuracy == GpsAccuracy.HIGH) {
            Priority.PRIORITY_HIGH_ACCURACY
        } else {
            Priority.PRIORITY_BALANCED_POWER_ACCURACY
        }
        val intervalMs = config.timeIntervalS * 1000
        val request = LocationRequest.Builder(priority, intervalMs)
            // never faster than the state's rate (default would be interval/6)
            .setMinUpdateIntervalMillis(intervalMs)
            .build()
        fusedClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
    }

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED

    /** Schedules/unschedules LiveExpired according to policy.liveUntilMs. */
    private fun rescheduleLiveTtl() {
        handler.removeCallbacks(ttlRunnable)
        val remainingMs = policy.liveUntilMs - System.currentTimeMillis()
        if (remainingMs > 0) handler.postDelayed(ttlRunnable, remainingMs)
    }

    // ---- geofencing (stop arrival without polling) ----

    @SuppressLint("MissingPermission")
    private fun armGeofences() {
        if (!hasLocationPermission()) {
            TrackingBus.log("geofences NOT armed — no location permission")
            return
        }
        // TODO(phase 2): stops from ApiClient.todayRoute(courierId).stops
        // (orders with lat/lon). Until login/route exist, mock in Cravinhos.
        val geofences = MOCK_STOPS.mapIndexed { i, (lat, lon) ->
            Geofence.Builder()
                .setRequestId("stop-${i + 1}")
                .setCircularRegion(lat, lon, GEOFENCE_RADIUS_M)
                .setExpirationDuration(Geofence.NEVER_EXPIRE) // short shift; removed at end
                .setTransitionTypes(
                    Geofence.GEOFENCE_TRANSITION_ENTER or
                        Geofence.GEOFENCE_TRANSITION_EXIT or
                        Geofence.GEOFENCE_TRANSITION_DWELL,
                )
                .setLoiteringDelay(LOITERING_MS) // dwell confirms actual stop
                .build()
        }
        val request = GeofencingRequest.Builder()
            // 0 = no initial trigger: arming inside a stop won't fire a false "arrived"
            .setInitialTrigger(0)
            .addGeofences(geofences)
            .build()
        geofencingClient.addGeofences(request, geofencePendingIntent)
            .addOnSuccessListener { TrackingBus.log("geofences armed: ${geofences.size} stops (${GEOFENCE_RADIUS_M}m)") }
            .addOnFailureListener { e -> TrackingBus.log("geofences FAILED: ${e.message}") }
    }

    // ---- activity recognition (nearly free accelerometer decides whether GPS turns on) ----

    @SuppressLint("MissingPermission")
    private fun startActivityRecognition() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACTIVITY_RECOGNITION) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            TrackingBus.log("activity recognition NO permission — motion not detected (GPS via debug/geofence only)")
            return
        }
        val client = ActivityRecognition.getClient(this)
        activityClient = client
        client.requestActivityUpdates(ACTIVITY_INTERVAL_MS, activityPendingIntent)
            .addOnFailureListener { e -> TrackingBus.log("activity recognition FAILED: ${e.message}") }
    }

    // ---- batch upload (never one request per point — §5 rule 4) ----

    private fun startUploadLoop() {
        if (uploadLoopJob?.isActive == true) return
        uploadLoopJob = serviceScope.launch {
            while (isActive) {
                delay(UPLOAD_INTERVAL_MS)
                uploadQueue("window_${UPLOAD_INTERVAL_MS / 60_000}min")
            }
        }
    }

    private fun triggerUpload(reason: String) {
        serviceScope.launch { uploadQueue(reason) }
    }

    /**
     * Queue upload with peek+ack semantics: [TrackingStore.peek] grabs the
     * batch, only [TrackingStore.ack] (after 200 OK) removes it.
     * Failure/timeout = points stay in queue and the next window retries
     * (simple backoff).
     */
    private suspend fun uploadQueue(reason: String) = uploadMutex.withLock {
        val batch = store.peek(BATCH_SIZE)
        if (batch.isEmpty()) return@withLock

        // TODO(login): real courierId (auth) and today's route routeId
        val ok = try {
            withTimeoutOrNull(UPLOAD_TIMEOUT_MS) {
                api.uploadTelemetry(MOCK_COURIER_ID, routeId = null, points = batch)
            } ?: run {
                TrackingBus.log("upload[$reason] timeout — queue preserved")
                false
            }
        } catch (e: Exception) {
            TrackingBus.log("upload[$reason] error ${e.javaClass.simpleName} — queue preserved")
            false
        }

        if (ok) {
            store.ack(batch.size)
            TrackingBus.log("upload[$reason]: ${batch.size} point(s) sent")
        } else {
            TrackingBus.log("upload[$reason] FAILED — ${batch.size} point(s) remain in queue")
        }
        publishState()
    }

    // ---- notification and public state ----

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            TRACKING_CHANNEL_ID,
            "Shift tracking",
            NotificationManager.IMPORTANCE_LOW, // LOW = silent; tracking does not interrupt
        ).apply {
            description = "Indicates that the shift is in progress and location is being collected."
            setSound(null, null)
        }
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(channel)
    }

    private fun startAsForeground() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, activeNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else {
            startForeground(NOTIFICATION_ID, activeNotification())
        }
    }

    private fun activeNotification(): Notification {
        return NotificationCompat.Builder(this, TRACKING_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation) // system icon (no mipmaps yet)
            .setContentTitle("Shift in progress")
            .setContentText("Active tracking · ${policy.state.name}")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSound(null)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    private fun updateNotification() {
        if (!shiftActive) return
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, activeNotification())
    }

    private fun publishState() {
        TrackingBus.publish {
            it.copy(
                shiftActive = shiftActive,
                state = policy.state,
                inReserve = policy.inReserve,
                pointsInQueue = store.currentSize(),
                battery = lastBatteryLevel,
                liveUntilMs = policy.liveUntilMs,
            )
        }
    }

    private fun describeCommand(cmd: TrackingCommand): String = when (cmd) {
        is TrackingCommand.EnableGps -> {
            val extra = if (cmd.config.immediateUpload) " · immediate upload" else ""
            "EnableGps(${cmd.config.timeIntervalS}s ${cmd.config.accuracy}$extra)"
        }

        is TrackingCommand.DisableGps -> "DisableGps"
        is TrackingCommand.SendBatch -> "SendBatch(${cmd.reason})"
    }

    companion object {
        private const val TRACKING_CHANNEL_ID = "tracking"
        private const val NOTIFICATION_ID = 4242

        /** Periodic batch interval (§5: 2–5 min; we use 3 min). */
        private const val UPLOAD_INTERVAL_MS = 3 * 60_000L
        private const val BATCH_SIZE = 200
        private const val UPLOAD_TIMEOUT_MS = 15_000L
        private const val FINAL_UPLOAD_GRACE_MS = 20_000L
        private const val ACTIVITY_INTERVAL_MS = 30_000L

        private const val GEOFENCE_RADIUS_M = 100f
        private const val LOITERING_MS = 30_000
        private const val DEFAULT_LIVE_TTL_MS = 90_000L

        /** TODO(login): will come from courier authentication. */
        private const val MOCK_COURIER_ID = "courier-mock-1"

        /**
         * TODO(phase 2): comes from ApiClient.todayRoute (orders with routing
         * lat/lon). Mock spread across downtown Cravinhos/SP
         * (-21.3414, -47.2831), stops a few hundred meters apart.
         */
        private val MOCK_STOPS = listOf(
            -21.3403 to -47.2825,
            -21.3389 to -47.2861,
            -21.3447 to -47.2805,
            -21.3355 to -47.2790,
            -21.3490 to -47.2905,
        )

        // ---- service actions/extras (used by MainActivity and receivers) ----

        const val ACTION_START_SHIFT = "br.com.entregalocal.motoboy.tracking.START_SHIFT"
        const val ACTION_STOP_SHIFT = "br.com.entregalocal.motoboy.tracking.STOP_SHIFT"
        const val ACTION_MOTION_EVENT = "br.com.entregalocal.motoboy.tracking.MOTION_EVENT"
        const val ACTION_LIVE_EVENT = "br.com.entregalocal.motoboy.tracking.LIVE_EVENT"
        const val ACTION_ARRIVED_EVENT = "br.com.entregalocal.motoboy.tracking.ARRIVED_EVENT"
        const val ACTION_DEPARTED_EVENT = "br.com.entregalocal.motoboy.tracking.DEPARTED_EVENT"

        const val EXTRA_MOVING = "moving"
        const val EXTRA_TTL_MS = "ttl_ms"
    }
}
