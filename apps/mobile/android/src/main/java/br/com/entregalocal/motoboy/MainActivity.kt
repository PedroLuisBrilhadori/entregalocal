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

// ---- paleta (dark) — cores do badge seguem a spec de estados do §5 ----

private val CorParado = Color(0xFF9E9E9E) // cinza
private val CorEmMovimento = Color(0xFF4FC3F7) // azul
private val CorAoVivo = Color(0xFF81C784) // verde
private val CorReserva = Color(0xFFFFB74D) // laranja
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

    // Fluxo de permissões via ActivityResult (mesma semântica do
    // ActivityCompat.requestPermissions, sem request code manual).
    private val pedidorPermissoes = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { concessoes ->
        if (concessoes.values.all { it }) {
            TrackingBus.log("permissões concedidas — iniciando serviço de jornada")
            iniciarServicoJornada()
        } else {
            val negadas = concessoes.filterValues { !it }.keys.joinToString { it.substringAfterLast('.') }
            TrackingBus.log("permissões NEGADAS ($negadas) — jornada não iniciada")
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

    // ---- permissões do rastreio (§5) ----

    /** FINE+COARSE p/ Fused/Geofence; ACTIVITY_RECOGNITION (29+) liga o GPS pelo
     *  movimento; POST_NOTIFICATIONS (33+) p/ a notificação do foreground service. */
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
            TrackingBus.log("pedindo permissões: ${pendentes.joinToString { it.substringAfterLast('.') }}")
            pedidorPermissoes.launch(pendentes.toTypedArray())
        }
    }

    // ---- controle do serviço (sem simulação — fonte real de eventos) ----

    private fun iniciarServicoJornada() {
        val intencao = Intent(this, TrackingForegroundService::class.java)
            .setAction(TrackingForegroundService.ACAO_START_JORNADA)
        ContextCompat.startForegroundService(this, intencao)
    }

    /** Encerra via stopService: o onDestroy do serviço aplica JornadaEncerrada
     *  (último EnviarBatch) e desarma GPS/geofences/activity. */
    private fun encerrarJornada() {
        stopService(Intent(this, TrackingForegroundService::class.java))
    }

    /** Botões de teste: forçam na policy eventos que no dia a dia chegam de
     *  geofence/activity/push. Só têm efeito com a jornada ativa. */
    private fun enviarEventoDebug(acao: String) {
        if (!TrackingBus.state.value.jornadaAtiva) {
            TrackingBus.log("evento debug ignorado — jornada não está ativa")
            return
        }
        startService(Intent(this, TrackingForegroundService::class.java).setAction(acao))
    }
}

// ---- mocks (apenas exibição; a lista REAL de paradas vem com login/rota) ----

/** Parada da rota para exibição; status avança só localmente ("pendente|chegou|entregue"). */
private data class ParadaMock(
    val ordem: Int,
    val cliente: String,
    val endereco: String,
    val etaMin: Int,
    val status: String,
)

/** Rota mock com endereços plausíveis de Cravinhos/SP — dados falsos, só para a UI. */
private fun paradasMockCravinhos(): List<ParadaMock> = listOf(
    ParadaMock(1, "Padaria Pão Quente", "Rua Barão do Rio Branco, 122 · Centro", 6, "pendente"),
    ParadaMock(2, "Farmácia Vida", "Av. Francisca de Azevedo, 455 · Centro", 9, "pendente"),
    ParadaMock(3, "Mercadinho do Zé", "Rua Álvares Cabral, 78 · Vila Ruiz", 14, "pendente"),
    ParadaMock(4, "Dona Marta", "Rua Duque de Caxias, 310 · Jardim Irapé", 18, "pendente"),
    ParadaMock(5, "Auto Peças Cravinhos", "Av. dos Trabalhadores, 1200 · Parque Industrial", 23, "pendente"),
)

// ---- tela principal ----

@Composable
private fun TelaJornada(
    aoIniciar: () -> Unit,
    aoEncerrar: () -> Unit,
    aoEventoDebug: (String) -> Unit,
) {
    // Estado REAL vindo do serviço: a TrackingPolicy roda no
    // TrackingForegroundService e publica no TrackingBus — a UI só observa.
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
                Text(if (ui.jornadaAtiva) "Encerrar jornada" else "Iniciar jornada")
            }
        }

        item {
            Text(
                "Eventos forçados (debug) — os reais vêm de geofence/activity/bateria",
                style = MaterialTheme.typography.titleSmall,
                color = CorTextoSuave,
            )
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BotaoDebug("Ao vivo 90s", Modifier.weight(1f), ui.jornadaAtiva) {
                        // TODO(fase 2): ao vivo chega por push do dashboard, não por botão
                        aoEventoDebug(TrackingForegroundService.ACAO_EVENTO_AO_VIVO)
                    }
                    Spacer(Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BotaoDebug("Cheguei (debug)", Modifier.weight(1f), ui.jornadaAtiva) {
                        aoEventoDebug(TrackingForegroundService.ACAO_EVENTO_CHEGOU)
                    }
                    BotaoDebug("Sai (debug)", Modifier.weight(1f), ui.jornadaAtiva) {
                        aoEventoDebug(TrackingForegroundService.ACAO_EVENTO_SAIU)
                    }
                }
            }
        }

        item {
            Text("Paradas de hoje", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        }
        items(paradas) { parada ->
            CardParada(
                parada = parada,
                onCheguei = {
                    paradas = paradas.map {
                        if (it.ordem == parada.ordem && it.status == "pendente") it.copy(status = "chegou") else it
                    }
                    // o mesmo evento que o geofence dispara sozinho (raio 100 m)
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
            Text("Log da policy", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        }
        if (ui.log.isEmpty()) {
            item {
                Text(
                    "Nenhum evento aplicado — toque em \"Iniciar jornada\".",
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

// ---- componentes ----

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
            "GPS ligado · 1 ponto/${c.timeIntervalS}s · ${c.accuracy}" +
                if (c.uploadImediato) " · upload imediato" else ""
        }
        ?: "GPS desligado · geofence cuida da chegada"

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            "Jornada de hoje",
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
                "Bateria $bateriaPct%" + if (emReserva) " · reserva" else "",
                style = MaterialTheme.typography.bodySmall,
                color = if (emReserva) CorReserva else CorTextoSuave,
            )
            if (aoVivoAteMs > 0 && estado == TrackingState.AO_VIVO) {
                Text(
                    "até ${horaDe(aoVivoAteMs)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = CorAoVivo,
                )
            }
        }
        Text(descricaoGps, style = MaterialTheme.typography.bodySmall, color = CorTextoSuave)
        Text(
            "$pontosNaFila pontos na fila",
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
                "pendente" -> Button(onClick = onCheguei) { Text("Cheguei") }
                "chegou" -> Button(onClick = onEntregue) { Text("Entregue") }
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
    TrackingState.PARADO -> "PARADO"
    TrackingState.EM_MOVIMENTO -> "EM MOVIMENTO"
    TrackingState.AO_VIVO -> "AO VIVO"
    TrackingState.RESERVA -> "RESERVA"
}

private val formatoHora = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault())

private fun horaDe(epochMs: Long): String = formatoHora.format(Instant.ofEpochMilli(epochMs))
