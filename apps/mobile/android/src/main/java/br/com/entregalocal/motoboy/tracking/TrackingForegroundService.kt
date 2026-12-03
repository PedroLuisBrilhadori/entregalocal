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
import br.com.entregalocal.shared.PontoTelemetria
import br.com.entregalocal.shared.TRACKING_CONFIGS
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
 * Foreground service for REAL tracking (docs/concepcao.md §5 — battery is a
 * tier-0 requirement). No Hilt: plain service that EXECUTES [TrackingPolicy]
 * from shared KMP as the source of truth.
 *
 * Policy threading contract ("single actor"): ALL onEvent calls go through the
 * service's main thread — onStartCommand runs on it, receivers deliver on it,
 * the FusedLocation callback is registered on the main looper, and the TTL
 * timer uses a main Handler. Uploads run in coroutines (never touching policy).
 *
 * Battery: no manual wake locks (FusedLocation manages its own) and GPS only
 * stays on in states with a config (EM_MOVIMENTO/AO_VIVO/RESERVA) — the policy
 * enforces this; this service strictly obeys its commands and never bypasses it.
 */
class TrackingForegroundService : Service() {

    // ---- source of truth and collaborators ----

    private val policy = TrackingPolicy()
    private val store = TrackingStore()
    private val api = ApiClient() // TODO(config): baseUrl per environment (10.0.2.2 = emulator)
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val handler = Handler(Looper.getMainLooper())
    private val mutexUpload = Mutex()

    private val fusedClient by lazy { LocationServices.getFusedLocationProviderClient(this) }
    private val geofencingClient by lazy { LocationServices.getGeofencingClient(this) }
    private var activityClient: ActivityRecognitionClient? = null

    private var jornadaAtiva = false
    private var jobLoopUpload: Job? = null
    private var ultimoNivelBateria: Float? = null
    private var ultimaBateriaPct = -1

    // ---- OS trigger PendingIntents ----

    // MUTABLE (API 31+): the OS attaches extras when firing (geofence transition /
    // activity result). Compile-time inlined constant — safe pre-31.
    private val flagsPendingIntent: Int
        get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }

    private val geofencePendingIntent: PendingIntent by lazy {
        PendingIntent.getBroadcast(
            this,
            0,
            Intent(this, GeofenceReceiver::class.java).setAction(GeofenceReceiver.ACAO_GEOFENCE),
            flagsPendingIntent,
        )
    }

    private val activityPendingIntent: PendingIntent by lazy {
        PendingIntent.getBroadcast(
            this,
            0,
            Intent(this, ActivityReceiver::class.java).setAction(ActivityReceiver.ACAO_ACTIVITY),
            flagsPendingIntent,
        )
    }

    // ---- sensors ----

    /** FusedLocation callback (main looper): each fix becomes a PontoTelemetria in the queue. */
    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            val pontos = result.locations.map { loc ->
                PontoTelemetria(
                    lat = loc.latitude,
                    lon = loc.longitude,
                    velocidadeKmh = if (loc.hasSpeed()) loc.speed * 3.6 else null,
                    precisaoM = if (loc.hasAccuracy()) loc.accuracy.toDouble() else null,
                    nivelBateria = ultimoNivelBateria?.toDouble(),
                    estado = policy.estado.name,
                    capturadoEm = loc.time, // fix epoch ms
                )
            }
            if (pontos.isEmpty()) return
            pontos.forEach { store.adicionar(it) }
            TrackingBus.log("+${pontos.size} point(s) [${policy.estado.name}]") // no coordinates — LGPD
            if (TRACKING_CONFIGS[policy.estado]?.uploadImediato == true) {
                dispararUpload("upload_imediato_ao_vivo")
            } else {
                publicarEstado()
            }
        }
    }

    /** Battery without polling: ACTION_BATTERY_CHANGED is sticky — arrives automatically on change. */
    private val bateriaReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val i = intent ?: return
            if (i.action != Intent.ACTION_BATTERY_CHANGED) return
            val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            if (level < 0 || scale <= 0) return
            val fracao = level.toFloat() / scale
            val pct = (fracao * 100).toInt()
            if (pct == ultimaBateriaPct) return // fires spuriously (plug, voltage); only 1% changes matter
            ultimaBateriaPct = pct
            ultimoNivelBateria = fracao
            aplicarEvento(TrackingEvent.NivelBateria(fracao), "NivelBateria($pct%)")
        }
    }

    /** Live TTL: policy revalidates the deadline when fired (renewal extended = no-op). */
    private val ttlRunnable = Runnable {
        aplicarSeJornada("AoVivoExpirou(timer)") { TrackingEvent.AoVivoExpirou }
    }

    // ---- lifecycle ----

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        criarCanalNotificacao()
        // defensive reset: new instance = new state (process can outlive the service)
        TrackingBus.publicar { it.copy(jornadaAtiva = false, estado = TrackingState.PARADO, aoVivoAteMs = 0) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACAO_START_JORNADA -> iniciarJornada()
            ACAO_STOP_JORNADA -> encerrarJornada()
            ACAO_EVENTO_MOVIMENTO -> {
                val movendo = intent.getBooleanExtra(EXTRA_MOVENDO, false)
                aplicarSeJornada("MovimentoDetectado($movendo)") { TrackingEvent.MovimentoDetectado(movendo) }
            }

            ACAO_EVENTO_AO_VIVO -> {
                val ttl = intent.getLongExtra(EXTRA_TTL_MS, TTL_PADRAO_AO_VIVO)
                aplicarSeJornada("AoVivoSolicitado(${ttl / 1000}s)") { TrackingEvent.AoVivoSolicitado(ttl) }
            }

            ACAO_EVENTO_CHEGOU -> aplicarSeJornada("ChegouNaParada(debug)") { TrackingEvent.ChegouNaParada }
            ACAO_EVENTO_SAIU -> aplicarSeJornada("SaiuDaParada(debug)") { TrackingEvent.SaiuDaParada }
        }
        // START_NOT_STICKY: if the OS kills it, the shift dies with it — the courier
        // relaunches via button (phase 2 can persist and resume).
        return START_NOT_STICKY
    }

    private fun iniciarJornada() {
        // foreground BEFORE any async work (5 s startForegroundService window)
        iniciarComoForeground()
        if (jornadaAtiva) return // duplicate START: idempotent
        jornadaAtiva = true

        ContextCompat.registerReceiver(
            this,
            bateriaReceiver,
            IntentFilter(Intent.ACTION_BATTERY_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED, // system broadcast: flag is ignored
        )
        armarGeofences()
        iniciarActivityRecognition()
        iniciarLoopUpload()

        aplicarEvento(TrackingEvent.JornadaIniciada, "JornadaIniciada")
    }

    private fun encerrarJornada() {
        if (!jornadaAtiva) {
            stopSelf()
            return
        }
        jornadaAtiva = false // before event so apply does not recreate notification
        aplicarEvento(TrackingEvent.JornadaEncerrada, "JornadaEncerrada") // → final EnviarBatch
        desarmarSensores()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        super.onDestroy()
        if (jornadaAtiva) {
            // destroyed without explicit STOP (external stopService / kill): best-effort stop
            jornadaAtiva = false
            aplicarEvento(TrackingEvent.JornadaEncerrada, "JornadaEncerrada(destroy)")
        }
        desarmarSensores() // idempotent
        TrackingBus.publicar { it.copy(jornadaAtiva = false, aoVivoAteMs = 0) }
        // The final upload (JornadaEncerrada → EnviarBatch) may be in flight: the
        // scope outlives the service as a live object in the process for a grace
        // window and then cancels itself. Failure = points stay in queue (lost
        // only if the process dies — SQLDelight in phase 2 solves this on disk).
        serviceScope.launch {
            delay(GRACA_UPLOAD_FINAL_MS)
            serviceScope.cancel()
        }
    }

    /** Turns off EVERYTHING that drains battery; safe to call more than once. */
    private fun desarmarSensores() {
        handler.removeCallbacksAndMessages(null) // kills the TTL timer
        fusedClient.removeLocationUpdates(locationCallback)
        geofencingClient.removeGeofences(geofencePendingIntent)
        activityClient?.removeActivityUpdates(activityPendingIntent)
        activityClient = null
        jobLoopUpload?.cancel()
        jobLoopUpload = null
        try {
            unregisterReceiver(bateriaReceiver)
        } catch (_: IllegalArgumentException) {
            // already unregistered
        }
    }

    // ---- policy execution ----

    /** Applies an event to the policy (main thread) and executes the emitted commands. */
    private fun aplicarEvento(evento: TrackingEvent, rotulo: String) {
        val comandos = policy.onEvent(evento, System.currentTimeMillis())
        val acoes = comandos.joinToString(", ", transform = ::descreverComando).ifEmpty { "no commands" }
        TrackingBus.log("$rotulo → $acoes")
        comandos.forEach(::executarComando)
        reagendarTtlAoVivo()
        publicarEstado()
        atualizarNotificacao()
    }

    private fun aplicarSeJornada(rotulo: String, evento: () -> TrackingEvent) {
        if (!jornadaAtiva) {
            TrackingBus.log("$rotulo ignored — shift is not active")
            return
        }
        aplicarEvento(evento(), rotulo)
    }

    private fun executarComando(comando: TrackingCommand) {
        when (comando) {
            is TrackingCommand.LigarGps -> ligarGps(comando.config)
            is TrackingCommand.DesligarGps -> fusedClient.removeLocationUpdates(locationCallback)
            is TrackingCommand.EnviarBatch -> dispararUpload(comando.motivo)
        }
    }

    /**
     * (Re)configures FusedLocation at the state's rate. BALANCED saves fine
     * GPS; HIGH only in live mode. Always remove first — reconfiguring without
     * removing would leave two callbacks at different rates running (battery!).
     */
    @SuppressLint("MissingPermission") // explicit guard: permission may be revoked in flight
    private fun ligarGps(config: TrackingConfig) {
        fusedClient.removeLocationUpdates(locationCallback)
        if (!temPermissaoLocalizacao()) {
            TrackingBus.log("NO location permission — GPS not enabled (revoked in flight?)")
            return
        }
        val prioridade = if (config.accuracy == GpsAccuracy.HIGH) {
            Priority.PRIORITY_HIGH_ACCURACY
        } else {
            Priority.PRIORITY_BALANCED_POWER_ACCURACY
        }
        val intervaloMs = config.timeIntervalS * 1000
        val request = LocationRequest.Builder(prioridade, intervaloMs)
            // never faster than the state's rate (default would be interval/6)
            .setMinUpdateIntervalMillis(intervaloMs)
            .build()
        fusedClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
    }

    private fun temPermissaoLocalizacao(): Boolean =
        ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED

    /** Schedules/unschedules AoVivoExpirou according to policy.aoVivoAteMs. */
    private fun reagendarTtlAoVivo() {
        handler.removeCallbacks(ttlRunnable)
        val restanteMs = policy.aoVivoAteMs - System.currentTimeMillis()
        if (restanteMs > 0) handler.postDelayed(ttlRunnable, restanteMs)
    }

    // ---- geofencing (stop arrival without polling) ----

    @SuppressLint("MissingPermission")
    private fun armarGeofences() {
        if (!temPermissaoLocalizacao()) {
            TrackingBus.log("geofences NOT armed — no location permission")
            return
        }
        // TODO(phase 2): stops from ApiClient.rotaHoje(entregadorId).paradas
        // (orders with lat/lon). Until login/route exist, mock in Cravinhos.
        val cercas = PARADAS_MOCK.mapIndexed { i, (lat, lon) ->
            Geofence.Builder()
                .setRequestId("parada-${i + 1}")
                .setCircularRegion(lat, lon, RAIO_GEOFENCE_M)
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
            .addGeofences(cercas)
            .build()
        geofencingClient.addGeofences(request, geofencePendingIntent)
            .addOnSuccessListener { TrackingBus.log("geofences armed: ${cercas.size} stops (${RAIO_GEOFENCE_M}m)") }
            .addOnFailureListener { e -> TrackingBus.log("geofences FAILED: ${e.message}") }
    }

    // ---- activity recognition (nearly free accelerometer decides whether GPS turns on) ----

    @SuppressLint("MissingPermission")
    private fun iniciarActivityRecognition() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACTIVITY_RECOGNITION) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            TrackingBus.log("activity recognition NO permission — motion not detected (GPS via debug/geofence only)")
            return
        }
        val client = ActivityRecognition.getClient(this)
        activityClient = client
        client.requestActivityUpdates(INTERVALO_ATIVIDADE_MS, activityPendingIntent)
            .addOnFailureListener { e -> TrackingBus.log("activity recognition FAILED: ${e.message}") }
    }

    // ---- batch upload (never one request per point — §5 rule 4) ----

    private fun iniciarLoopUpload() {
        if (jobLoopUpload?.isActive == true) return
        jobLoopUpload = serviceScope.launch {
            while (isActive) {
                delay(INTERVALO_UPLOAD_MS)
                uploadFila("janela_${INTERVALO_UPLOAD_MS / 60_000}min")
            }
        }
    }

    private fun dispararUpload(motivo: String) {
        serviceScope.launch { uploadFila(motivo) }
    }

    /**
     * Queue upload with peek+ack semantics: [TrackingStore.espiar] grabs the
     * batch, only [TrackingStore.confirmar] (after 200 OK) removes it.
     * Failure/timeout = points stay in queue and the next window retries
     * (simple backoff).
     */
    private suspend fun uploadFila(motivo: String) = mutexUpload.withLock {
        val lote = store.espiar(TAMANHO_LOTE)
        if (lote.isEmpty()) return@withLock

        // TODO(login): real entregadorId (auth) and today's route rotaId
        val ok = try {
            withTimeoutOrNull(TIMEOUT_UPLOAD_MS) {
                api.uploadTelemetria(ENTREGADOR_ID_MOCK, rotaId = null, pontos = lote)
            } ?: run {
                TrackingBus.log("upload[$motivo] timeout — queue preserved")
                false
            }
        } catch (e: Exception) {
            TrackingBus.log("upload[$motivo] error ${e.javaClass.simpleName} — queue preserved")
            false
        }

        if (ok) {
            store.confirmar(lote.size)
            TrackingBus.log("upload[$motivo]: ${lote.size} point(s) sent")
        } else {
            TrackingBus.log("upload[$motivo] FAILED — ${lote.size} point(s) remain in queue")
        }
        publicarEstado()
    }

    // ---- notification and public state ----

    private fun criarCanalNotificacao() {
        val canal = NotificationChannel(
            CANAL_TRACKING,
            "Shift tracking",
            NotificationManager.IMPORTANCE_LOW, // LOW = silent; tracking does not interrupt
        ).apply {
            description = "Indicates that the shift is in progress and location is being collected."
            setSound(null, null)
        }
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(canal)
    }

    private fun iniciarComoForeground() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(ID_NOTIFICACAO, notificacaoAtiva(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else {
            startForeground(ID_NOTIFICACAO, notificacaoAtiva())
        }
    }

    private fun notificacaoAtiva(): Notification {
        return NotificationCompat.Builder(this, CANAL_TRACKING)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation) // system icon (no mipmaps yet)
            .setContentTitle("Shift in progress")
            .setContentText("Active tracking · ${policy.estado.name}")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSound(null)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    private fun atualizarNotificacao() {
        if (!jornadaAtiva) return
        getSystemService(NotificationManager::class.java).notify(ID_NOTIFICACAO, notificacaoAtiva())
    }

    private fun publicarEstado() {
        TrackingBus.publicar {
            it.copy(
                jornadaAtiva = jornadaAtiva,
                estado = policy.estado,
                emReserva = policy.emReserva,
                pontosNaFila = store.tamanho(),
                bateria = ultimoNivelBateria,
                aoVivoAteMs = policy.aoVivoAteMs,
            )
        }
    }

    private fun descreverComando(cmd: TrackingCommand): String = when (cmd) {
        is TrackingCommand.LigarGps -> {
            val extra = if (cmd.config.uploadImediato) " · immediate upload" else ""
            "LigarGps(${cmd.config.timeIntervalS}s ${cmd.config.accuracy}$extra)"
        }

        is TrackingCommand.DesligarGps -> "DesligarGps"
        is TrackingCommand.EnviarBatch -> "EnviarBatch(${cmd.motivo})"
    }

    companion object {
        private const val CANAL_TRACKING = "tracking"
        private const val ID_NOTIFICACAO = 4242

        /** Periodic batch interval (§5: 2–5 min; we use 3 min). */
        private const val INTERVALO_UPLOAD_MS = 3 * 60_000L
        private const val TAMANHO_LOTE = 200
        private const val TIMEOUT_UPLOAD_MS = 15_000L
        private const val GRACA_UPLOAD_FINAL_MS = 20_000L
        private const val INTERVALO_ATIVIDADE_MS = 30_000L

        private const val RAIO_GEOFENCE_M = 100f
        private const val LOITERING_MS = 30_000
        private const val TTL_PADRAO_AO_VIVO = 90_000L

        /** TODO(login): will come from courier authentication. */
        private const val ENTREGADOR_ID_MOCK = "entregador-mock-1"

        /**
         * TODO(phase 2): comes from ApiClient.rotaHoje (orders with routing
         * lat/lon). Mock spread across downtown Cravinhos/SP
         * (-21.3414, -47.2831), stops a few hundred meters apart.
         */
        private val PARADAS_MOCK = listOf(
            -21.3403 to -47.2825,
            -21.3389 to -47.2861,
            -21.3447 to -47.2805,
            -21.3355 to -47.2790,
            -21.3490 to -47.2905,
        )

        // ---- service actions/extras (used by MainActivity and receivers) ----

        const val ACAO_START_JORNADA = "br.com.entregalocal.motoboy.tracking.START_JORNADA"
        const val ACAO_STOP_JORNADA = "br.com.entregalocal.motoboy.tracking.STOP_JORNADA"
        const val ACAO_EVENTO_MOVIMENTO = "br.com.entregalocal.motoboy.tracking.EVENTO_MOVIMENTO"
        const val ACAO_EVENTO_AO_VIVO = "br.com.entregalocal.motoboy.tracking.EVENTO_AO_VIVO"
        const val ACAO_EVENTO_CHEGOU = "br.com.entregalocal.motoboy.tracking.EVENTO_CHEGOU"
        const val ACAO_EVENTO_SAIU = "br.com.entregalocal.motoboy.tracking.EVENTO_SAIU"

        const val EXTRA_MOVENDO = "movendo"
        const val EXTRA_TTL_MS = "ttl_ms"
    }
}
