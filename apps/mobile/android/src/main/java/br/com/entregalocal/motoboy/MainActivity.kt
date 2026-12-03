package br.com.entregalocal.motoboy

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import br.com.entregalocal.motoboy.tracking.TrackingBus
import br.com.entregalocal.motoboy.tracking.TrackingForegroundService
import br.com.entregalocal.shared.TRACKING_CONFIGS
import br.com.entregalocal.shared.TrackingState
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.roundToInt

// ---- palette (dark) — badge colors follow the §5 state spec ----

private val CorParado = Color(0xFF9E9E9E) // gray
private val CorEmMovimento = Color(0xFF4FC3F7) // blue
private val CorAoVivo = Color(0xFF81C784) // green
private val CorReserva = Color(0xFFFFB74D) // orange
private val CorTextoSuave = Color(0xFF9AA4AD)

private val EsquemaEscuro = darkColorScheme(
    background = Color(0xFF101418),
    surface = Color(0xFF161B20),
    surfaceVariant = Color(0xFF1D242B),
    primary = CorEmMovimento,
    onPrimary = Color(0xFF06222E),
    onBackground = Color(0xFFE4E9ED),
    onSurface = Color(0xFFE4E9ED),
)

class MainActivity : ComponentActivity() {

    // Permission flow via ActivityResult (same semantics as
    // ActivityCompat.requestPermissions, without a manual request code).
    private val pedidorPermissoes = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { concessoes ->
        if (concessoes.values.all { it }) {
            TrackingBus.log("permissions granted — starting shift service")
            iniciarServicoJornada()
        } else {
            val negadas = concessoes.filterValues { !it }.keys.joinToString { it.substringAfterLast('.') }
            TrackingBus.log("permissions DENIED ($negadas) — shift not started")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = EsquemaEscuro) {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    TelaJornada(
                        aoIniciar = ::pedirPermissoesEIniciar,
                        aoEncerrar = ::encerrarJornada,
                        aoEventoDebug = ::enviarEventoDebug,
                    )
                }
            }
        }
    }

    // ---- tracking permissions (§5) ----

    /** FINE+COARSE for Fused/Geofence; ACTIVITY_RECOGNITION (29+) enables GPS on
     *  motion; POST_NOTIFICATIONS (33+) for the foreground service notification. */
    private fun permissoesNecessarias(): List<String> = buildList {
        add(Manifest.permission.ACCESS_FINE_LOCATION)
        add(Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) add(Manifest.permission.ACTIVITY_RECOGNITION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) add(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun pedirPermissoesEIniciar() {
        val pendentes = permissoesNecessarias()
            .filter { ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED }
        if (pendentes.isEmpty()) {
            iniciarServicoJornada()
        } else {
            TrackingBus.log("requesting permissions: ${pendentes.joinToString { it.substringAfterLast('.') }}")
            pedidorPermissoes.launch(pendentes.toTypedArray())
        }
    }

    // ---- service control (no simulation — real event source) ----

    private fun iniciarServicoJornada() {
        val intencao = Intent(this, TrackingForegroundService::class.java)
            .setAction(TrackingForegroundService.ACAO_START_JORNADA)
        ContextCompat.startForegroundService(this, intencao)
    }

    /** Stops via stopService: the service's onDestroy applies JornadaEncerrada
     *  (final EnviarBatch) and disarms GPS/geofences/activity. */
    private fun encerrarJornada() {
        stopService(Intent(this, TrackingForegroundService::class.java))
    }

    /** Test buttons: force events on the policy that normally arrive from
     *  geofence/activity/push. Only take effect while the shift is active. */
    private fun enviarEventoDebug(acao: String) {
        if (!TrackingBus.state.value.jornadaAtiva) {
            TrackingBus.log("debug event ignored — shift is not active")
            return
        }
        startService(Intent(this, TrackingForegroundService::class.java).setAction(acao))
    }
}

// ---- mocks (display only; the REAL stop list comes with login/route) ----

/** Route stop for display; status advances locally only ("pendente|chegou|entregue"). */
private data class ParadaMock(
    val ordem: Int,
    val cliente: String,
    val endereco: String,
    val etaMin: Int,
    val status: String,
)

/** Mock route with plausible Cravinhos/SP addresses — fake data, UI only. */
private fun paradasMockCravinhos(): List<ParadaMock> = listOf(
    ParadaMock(1, "Padaria Pão Quente", "Rua Barão do Rio Branco, 122 · Centro", 6, "pendente"),
    ParadaMock(2, "Farmácia Vida", "Av. Francisca de Azevedo, 455 · Centro", 9, "pendente"),
    ParadaMock(3, "Mercadinho do Zé", "Rua Álvares Cabral, 78 · Vila Ruiz", 14, "pendente"),
    ParadaMock(4, "Dona Marta", "Rua Duque de Caxias, 310 · Jardim Irapé", 18, "pendente"),
    ParadaMock(5, "Auto Peças Cravinhos", "Av. dos Trabalhadores, 1200 · Parque Industrial", 23, "pendente"),
)

// ---- main screen ----

@Composable
private fun TelaJornada(
    aoIniciar: () -> Unit,
    aoEncerrar: () -> Unit,
    aoEventoDebug: (String) -> Unit,
) {
    // REAL state coming from the service: TrackingPolicy runs inside
    // TrackingForegroundService and publishes to TrackingBus — the UI only observes.
    val ui by TrackingBus.state.collectAsState()

    var paradas by remember { mutableStateOf(paradasMockCravinhos()) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { CabecalhoJornada(ui.estado, ui.emReserva, ui.pontosNaFila, ui.bateria, ui.aoVivoAteMs) }

        item {
            Button(
                onClick = { if (ui.jornadaAtiva) aoEncerrar() else aoIniciar() },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (ui.jornadaAtiva) "End shift" else "Start shift")
            }
        }

        item {
            Text(
                "Forced events (debug) — real ones come from geofence/activity/battery",
                style = MaterialTheme.typography.titleSmall,
                color = CorTextoSuave,
            )
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BotaoDebug("Live 90s", Modifier.weight(1f), ui.jornadaAtiva) {
                        // TODO(phase 2): live mode arrives via dashboard push, not a button
                        aoEventoDebug(TrackingForegroundService.ACAO_EVENTO_AO_VIVO)
                    }
                    Spacer(Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BotaoDebug("Arrived (debug)", Modifier.weight(1f), ui.jornadaAtiva) {
                        aoEventoDebug(TrackingForegroundService.ACAO_EVENTO_CHEGOU)
                    }
                    BotaoDebug("Left (debug)", Modifier.weight(1f), ui.jornadaAtiva) {
                        aoEventoDebug(TrackingForegroundService.ACAO_EVENTO_SAIU)
                    }
                }
            }
        }

        item {
            Text("Today's stops", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        }
        items(paradas) { parada ->
            CardParada(
                parada = parada,
                onCheguei = {
                    paradas = paradas.map {
                        if (it.ordem == parada.ordem && it.status == "pendente") it.copy(status = "chegou") else it
                    }
                    // same event that geofence fires automatically (100 m radius)
                    aoEventoDebug(TrackingForegroundService.ACAO_EVENTO_CHEGOU)
                },
                onEntregue = {
                    paradas = paradas.map {
                        if (it.ordem == parada.ordem && it.status == "chegou") it.copy(status = "entregue") else it
                    }
                },
            )
        }

        item {
            Text("Policy log", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        }
        if (ui.log.isEmpty()) {
            item {
                Text(
                    "No events applied — tap \"Start shift\".",
                    style = MaterialTheme.typography.bodySmall,
                    color = CorTextoSuave,
                )
            }
        } else {
            items(ui.log) { linha ->
                Text(
                    linha,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 12.sp,
                    color = CorTextoSuave,
                )
            }
        }
    }
}

// ---- components ----

@Composable
private fun CabecalhoJornada(
    estado: TrackingState,
    emReserva: Boolean,
    pontosNaFila: Int,
    bateria: Float?,
    aoVivoAteMs: Long,
) {
    val config = TRACKING_CONFIGS[estado]
    val descricaoGps = config
        ?.let { c ->
            "GPS on · 1 point/${c.timeIntervalS}s · ${c.accuracy}" +
                if (c.uploadImediato) " · immediate upload" else ""
        }
        ?: "GPS off · geofence handles arrival"

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            "Today's shift",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold,
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Surface(color = corDoEstado(estado), shape = RoundedCornerShape(6.dp)) {
                Text(
                    nomeEstado(estado),
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    color = Color(0xFF0B0E11),
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp,
                )
            }
            val bateriaPct = bateria?.let { (it * 100).roundToInt() }?.toString() ?: "--"
            Text(
                "Battery $bateriaPct%" + if (emReserva) " · reserve" else "",
                style = MaterialTheme.typography.bodySmall,
                color = if (emReserva) CorReserva else CorTextoSuave,
            )
            if (aoVivoAteMs > 0 && estado == TrackingState.AO_VIVO) {
                Text(
                    "until ${horaDe(aoVivoAteMs)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = CorAoVivo,
                )
            }
        }
        Text(descricaoGps, style = MaterialTheme.typography.bodySmall, color = CorTextoSuave)
        Text(
            "$pontosNaFila points in queue",
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun BotaoDebug(texto: String, modifier: Modifier = Modifier, habilitado: Boolean, onClick: () -> Unit) {
    OutlinedButton(onClick = onClick, modifier = modifier, enabled = habilitado) {
        Text(texto, maxLines = 1)
    }
}

@Composable
private fun CardParada(parada: ParadaMock, onCheguei: () -> Unit, onEntregue: () -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text("#${parada.ordem} · ${parada.cliente}", fontWeight = FontWeight.SemiBold)
                Text(parada.endereco, style = MaterialTheme.typography.bodySmall, color = CorTextoSuave)
                Text(
                    "ETA ${parada.etaMin} min · ${parada.status}",
                    style = MaterialTheme.typography.bodySmall,
                    color = if (parada.status == "entregue") CorAoVivo else CorTextoSuave,
                )
            }
            Spacer(Modifier.width(10.dp))
            when (parada.status) {
                "pendente" -> Button(onClick = onCheguei) { Text("Arrived") }
                "chegou" -> Button(onClick = onEntregue) { Text("Delivered") }
                else -> Text("✓", color = CorAoVivo, fontWeight = FontWeight.Bold, fontSize = 18.sp)
            }
        }
    }
}

// ---- helpers ----

private fun corDoEstado(estado: TrackingState): Color = when (estado) {
    TrackingState.PARADO -> CorParado
    TrackingState.EM_MOVIMENTO -> CorEmMovimento
    TrackingState.AO_VIVO -> CorAoVivo
    TrackingState.RESERVA -> CorReserva
}

private fun nomeEstado(estado: TrackingState): String = when (estado) {
    TrackingState.PARADO -> "STOPPED"
    TrackingState.EM_MOVIMENTO -> "MOVING"
    TrackingState.AO_VIVO -> "LIVE"
    TrackingState.RESERVA -> "RESERVE"
}

private val formatoHora = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault())

private fun horaDe(epochMs: Long): String = formatoHora.format(Instant.ofEpochMilli(epochMs))
