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
 * Foreground service do rastreio REAL (docs/concepcao.md §5 — bateria é
 * requisito de nível 0). Sem Hilt: serviço puro que EXECUTA a
 * [TrackingPolicy] do shared KMP como fonte de verdade.
 *
 * Contrato de threads da policy ("single actor"): TODOS os onEvent passam pela
 * main thread do serviço — onStartCommand roda nela, os receivers entregam
 * nela, o callback do FusedLocation é registrado no main looper e o timer de
 * TTL usa um Handler do main. Upload roda em coroutines (não toca a policy).
 *
 * Bateria: nenhum wake lock manual (o FusedLocation gerencia os seus) e o GPS
 * só fica ligado nos estados com config (EM_MOVIMENTO/AO_VIVO/RESERVA) — a
 * policy garante; este serviço apenas obedece aos comandos, nunca contorna.
 */
class TrackingForegroundService : Service() {

    // ---- fonte de verdade e vizinhança ----

    private val policy = TrackingPolicy()
    private val store = TrackingStore()
    private val api = ApiClient() // TODO(config): baseUrl por ambiente (10.0.2.2 = emulador)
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

    // ---- PendingIntents dos triggers do SO ----

    // MUTABLE (API 31+): o SO anexa extras no disparo (transição do geofence /
    // resultado da atividade). Constante inlined no compile — seguro pré-31.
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

    // ---- sensores ----

    /** Callback do FusedLocation (main looper): cada fix vira PontoTelemetria na fila. */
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
                    capturadoEm = loc.time, // epoch ms do fix
                )
            }
            if (pontos.isEmpty()) return
            pontos.forEach { store.adicionar(it) }
            TrackingBus.log("+${pontos.size} ponto(s) [${policy.estado.name}]") // sem coordenadas — LGPD
            if (TRACKING_CONFIGS[policy.estado]?.uploadImediato == true) {
                dispararUpload("upload_imediato_ao_vivo")
            } else {
                publicarEstado()
            }
        }
    }

    /** Bateria sem polling: ACTION_BATTERY_CHANGED é sticky — chega sozinha a cada mudança. */
    private val bateriaReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val i = intent ?: return
            if (i.action != Intent.ACTION_BATTERY_CHANGED) return
            val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            if (level < 0 || scale <= 0) return
            val fracao = level.toFloat() / scale
            val pct = (fracao * 100).toInt()
            if (pct == ultimaBateriaPct) return // dispara à toa (plug, voltage); só 1% conta
            ultimaBateriaPct = pct
            ultimoNivelBateria = fracao
            aplicarEvento(TrackingEvent.NivelBateria(fracao), "NivelBateria($pct%)")
        }
    }

    /** TTL do ao_vivo: a policy revalida o prazo no disparo (renovação estendeu = no-op). */
    private val ttlRunnable = Runnable {
        aplicarSeJornada("AoVivoExpirou(timer)") { TrackingEvent.AoVivoExpirou }
    }

    // ---- ciclo de vida ----

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        criarCanalNotificacao()
        // reset defensivo: instância nova = estado novo (processo pode sobreviver ao service)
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
        // START_NOT_STICKY: se o SO matar, a jornada morre junto — o motoboy
        // relança pelo botão (fase 2 pode persistir e retomar).
        return START_NOT_STICKY
    }

    private fun iniciarJornada() {
        // foreground ANTES de qualquer async (janela de 5 s do startForegroundService)
        iniciarComoForeground()
        if (jornadaAtiva) return // START duplicado: idempotente
        jornadaAtiva = true

        ContextCompat.registerReceiver(
            this,
            bateriaReceiver,
            IntentFilter(Intent.ACTION_BATTERY_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED, // broadcast de sistema: flag é ignorada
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
        jornadaAtiva = false // antes do evento p/ não recriar notificação no apply
        aplicarEvento(TrackingEvent.JornadaEncerrada, "JornadaEncerrada") // → EnviarBatch final
        desarmarSensores()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        super.onDestroy()
        if (jornadaAtiva) {
            // destruído sem STOP explícito (stopService externo / kill): encerra best-effort
            jornadaAtiva = false
            aplicarEvento(TrackingEvent.JornadaEncerrada, "JornadaEncerrada(destroy)")
        }
        desarmarSensores() // idempotente
        TrackingBus.publicar { it.copy(jornadaAtiva = false, aoVivoAteMs = 0) }
        // O upload final (JornadaEncerrada → EnviarBatch) pode estar em voo: o
        // scope sobrevive ao service como objeto vivo no processo por uma janela
        // de graça e então se auto-cancela. Falha = pontos ficam na fila (perdida
        // só se o processo morrer — SQLDelight na fase 2 resolve em disco).
        serviceScope.launch {
            delay(GRACA_UPLOAD_FINAL_MS)
            serviceScope.cancel()
        }
    }

    /** Desliga TUDO que gasta bateria; seguro chamar mais de uma vez. */
    private fun desarmarSensores() {
        handler.removeCallbacksAndMessages(null) // mata o timer de TTL
        fusedClient.removeLocationUpdates(locationCallback)
        geofencingClient.removeGeofences(geofencePendingIntent)
        activityClient?.removeActivityUpdates(activityPendingIntent)
        activityClient = null
        jobLoopUpload?.cancel()
        jobLoopUpload = null
        try {
            unregisterReceiver(bateriaReceiver)
        } catch (_: IllegalArgumentException) {
            // já desregistrado
        }
    }

    // ---- execução da policy ----

    /** Aplica um evento na policy (main thread) e executa os comandos emitidos. */
    private fun aplicarEvento(evento: TrackingEvent, rotulo: String) {
        val comandos = policy.onEvent(evento, System.currentTimeMillis())
        val acoes = comandos.joinToString(", ", transform = ::descreverComando).ifEmpty { "nenhum comando" }
        TrackingBus.log("$rotulo → $acoes")
        comandos.forEach(::executarComando)
        reagendarTtlAoVivo()
        publicarEstado()
        atualizarNotificacao()
    }

    private fun aplicarSeJornada(rotulo: String, evento: () -> TrackingEvent) {
        if (!jornadaAtiva) {
            TrackingBus.log("$rotulo ignorado — jornada não está ativa")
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
     * (Re)configura o FusedLocation na taxa do estado. BALANCED poupa GPS
     * fino; HIGH só no ao_vivo. Sempre remove antes — reconfigurar sem remover
     * deixaria dois callbacks de taxas diferentes rodando (bateria!).
     */
    @SuppressLint("MissingPermission") // guard explícito: permissão pode ser revogada em voo
    private fun ligarGps(config: TrackingConfig) {
        fusedClient.removeLocationUpdates(locationCallback)
        if (!temPermissaoLocalizacao()) {
            TrackingBus.log("SEM permissão de localização — GPS não ligado (revogada em voo?)")
            return
        }
        val prioridade = if (config.accuracy == GpsAccuracy.HIGH) {
            Priority.PRIORITY_HIGH_ACCURACY
        } else {
            Priority.PRIORITY_BALANCED_POWER_ACCURACY
        }
        val intervaloMs = config.timeIntervalS * 1000
        val request = LocationRequest.Builder(prioridade, intervaloMs)
            // nunca mais rápido que a taxa do estado (o default seria intervalo/6)
            .setMinUpdateIntervalMillis(intervaloMs)
            .build()
        fusedClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
    }

    private fun temPermissaoLocalizacao(): Boolean =
        ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED

    /** Agenda/desagenda o disparo de AoVivoExpirou conforme policy.aoVivoAteMs. */
    private fun reagendarTtlAoVivo() {
        handler.removeCallbacks(ttlRunnable)
        val restanteMs = policy.aoVivoAteMs - System.currentTimeMillis()
        if (restanteMs > 0) handler.postDelayed(ttlRunnable, restanteMs)
    }

    // ---- geofencing (chegada na parada sem polling) ----

    @SuppressLint("MissingPermission")
    private fun armarGeofences() {
        if (!temPermissaoLocalizacao()) {
            TrackingBus.log("geofences NÃO armados — sem permissão de localização")
            return
        }
        // TODO(fase 2): paradas de ApiClient.rotaHoje(entregadorId).paradas
        // (pedidos com lat/lon). Enquanto não há login/rota, mock em Cravinhos.
        val cercas = PARADAS_MOCK.mapIndexed { i, (lat, lon) ->
            Geofence.Builder()
                .setRequestId("parada-${i + 1}")
                .setCircularRegion(lat, lon, RAIO_GEOFENCE_M)
                .setExpirationDuration(Geofence.NEVER_EXPIRE) // jornada curta; removidas no fim
                .setTransitionTypes(
                    Geofence.GEOFENCE_TRANSITION_ENTER or
                        Geofence.GEOFENCE_TRANSITION_EXIT or
                        Geofence.GEOFENCE_TRANSITION_DWELL,
                )
                .setLoiteringDelay(LOITERING_MS) // dwell confirma parada de verdade
                .build()
        }
        val request = GeofencingRequest.Builder()
            // 0 = sem trigger inicial: armar dentro de uma parada não dispara "chegou" falso
            .setInitialTrigger(0)
            .addGeofences(cercas)
            .build()
        geofencingClient.addGeofences(request, geofencePendingIntent)
            .addOnSuccessListener { TrackingBus.log("geofences armados: ${cercas.size} paradas (${RAIO_GEOFENCE_M}m)") }
            .addOnFailureListener { e -> TrackingBus.log("geofences FALHARAM: ${e.message}") }
    }

    // ---- activity recognition (acelerômetro ~grátis decide se o GPS liga) ----

    @SuppressLint("MissingPermission")
    private fun iniciarActivityRecognition() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACTIVITY_RECOGNITION) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            TrackingBus.log("activity recognition SEM permissão — movimento não detecta (GPS só via debug/geofence)")
            return
        }
        val client = ActivityRecognition.getClient(this)
        activityClient = client
        client.requestActivityUpdates(INTERVALO_ATIVIDADE_MS, activityPendingIntent)
            .addOnFailureListener { e -> TrackingBus.log("activity recognition FALHOU: ${e.message}") }
    }

    // ---- upload em batch (nunca request por ponto — §5 regra 4) ----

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
     * Upload da fila com semântica peek+ack: [TrackingStore.espiar] pega o
     * lote, só [TrackingStore.confirmar] (após 200 OK) remove. Falha/timeout =
     * pontos ficam na fila e a próxima janela tenta de novo (backoff simples).
     */
    private suspend fun uploadFila(motivo: String) = mutexUpload.withLock {
        val lote = store.espiar(TAMANHO_LOTE)
        if (lote.isEmpty()) return@withLock

        // TODO(login): entregadorId real (autenticação) e rotaId da rota do dia
        val ok = try {
            withTimeoutOrNull(TIMEOUT_UPLOAD_MS) {
                api.uploadTelemetria(ENTREGADOR_ID_MOCK, rotaId = null, pontos = lote)
            } ?: run {
                TrackingBus.log("upload[$motivo] timeout — fila preservada")
                false
            }
        } catch (e: Exception) {
            TrackingBus.log("upload[$motivo] erro ${e.javaClass.simpleName} — fila preservada")
            false
        }

        if (ok) {
            store.confirmar(lote.size)
            TrackingBus.log("upload[$motivo]: ${lote.size} ponto(s) enviados")
        } else {
            TrackingBus.log("upload[$motivo] FALHOU — ${lote.size} ponto(s) seguem na fila")
        }
        publicarEstado()
    }

    // ---- notificação e estado público ----

    private fun criarCanalNotificacao() {
        val canal = NotificationChannel(
            CANAL_TRACKING,
            "Rastreio de jornada",
            NotificationManager.IMPORTANCE_LOW, // LOW = sem som; rastreio não interrompe
        ).apply {
            description = "Indica que a jornada está em andamento e a localização está sendo coletada."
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
            .setSmallIcon(android.R.drawable.ic_menu_mylocation) // ícone de sistema (ainda não há mipmaps)
            .setContentTitle("Jornada em andamento")
            .setContentText("Rastreio ativo · ${policy.estado.name}")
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
            val extra = if (cmd.config.uploadImediato) " · upload imediato" else ""
            "LigarGps(${cmd.config.timeIntervalS}s ${cmd.config.accuracy}$extra)"
        }

        is TrackingCommand.DesligarGps -> "DesligarGps"
        is TrackingCommand.EnviarBatch -> "EnviarBatch(${cmd.motivo})"
    }

    companion object {
        private const val CANAL_TRACKING = "tracking"
        private const val ID_NOTIFICACAO = 4242

        /** Intervalo do batch periódico (§5: 2–5 min; usamos 3 min). */
        private const val INTERVALO_UPLOAD_MS = 3 * 60_000L
        private const val TAMANHO_LOTE = 200
        private const val TIMEOUT_UPLOAD_MS = 15_000L
        private const val GRACA_UPLOAD_FINAL_MS = 20_000L
        private const val INTERVALO_ATIVIDADE_MS = 30_000L

        private const val RAIO_GEOFENCE_M = 100f
        private const val LOITERING_MS = 30_000
        private const val TTL_PADRAO_AO_VIVO = 90_000L

        /** TODO(login): virá da autenticação do entregador. */
        private const val ENTREGADOR_ID_MOCK = "entregador-mock-1"

        /**
         * TODO(fase 2): vir de ApiClient.rotaHoje (pedidos com lat/lon da
         * roteirização). Mock espalhado pelo centro de Cravinhos/SP
         * (-21.3414, -47.2831), paradas a algumas centenas de metros.
         */
        private val PARADAS_MOCK = listOf(
            -21.3403 to -47.2825,
            -21.3389 to -47.2861,
            -21.3447 to -47.2805,
            -21.3355 to -47.2790,
            -21.3490 to -47.2905,
        )

        // ---- ações/extras do serviço (MainActivity e receivers usam) ----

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
