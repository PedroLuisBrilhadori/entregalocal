package br.com.entregalocal.motoboy

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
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
import br.com.entregalocal.shared.TRACKING_CONFIGS
import br.com.entregalocal.shared.TrackingCommand
import br.com.entregalocal.shared.TrackingEvent
import br.com.entregalocal.shared.TrackingPolicy
import br.com.entregalocal.shared.TrackingState
import kotlinx.coroutines.delay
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
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = EsquemaEscuro) {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    TelaJornada()
                }
            }
        }
    }
}

// ---- mocks (fase de esqueleto — sem rede, sem GPS) ----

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
private fun TelaJornada() {
    // TrackingPolicy REAL do shared: pura e instantânea — decide na thread de
    // UI sem coroutine. Os botões simulam os eventos que, na próxima fase,
    // FusedLocation / GeofencingClient / ActivityRecognition vão disparar.
    val policy = remember { TrackingPolicy() }

    // A policy é mutável "por dentro" (var estado), então o Compose não a
    // observa; o tick força a recomposição a cada evento aplicado.
    var tick by remember { mutableIntStateOf(0) }
    var jornadaAtiva by remember { mutableStateOf(false) }
    var movendo by remember { mutableStateOf(false) }
    var bateria by remember { mutableFloatStateOf(0.87f) }
    var emReservaSimulada by remember { mutableStateOf(false) }
    var pontosNaFila by remember { mutableIntStateOf(0) }
    var paradas by remember { mutableStateOf(paradasMockCravinhos()) }
    val logAcoes = remember { mutableStateListOf<String>() }

    fun aplicarEvento(evento: TrackingEvent, rotulo: String) {
        val comandos = policy.onEvent(evento, System.currentTimeMillis())
        // Simulação da fila de telemetria (§5 regra 4): EnviarBatch esvazia a
        // fila; estado com GPS ligado captura um ponto por evento (no app real
        // é 1 ponto a cada timeIntervalS).
        if (comandos.any { it is TrackingCommand.EnviarBatch }) pontosNaFila = 0
        if (TRACKING_CONFIGS[policy.estado] != null) pontosNaFila += 1
        val acoes = comandos.joinToString(", ") { formatarComando(it) }.ifEmpty { "nenhum comando" }
        logAcoes.add(0, "${horaAgora()}  $rotulo → $acoes")
        while (logAcoes.size > 30) logAcoes.removeAt(logAcoes.lastIndex)
        tick += 1
    }

    // TTL do ao_vivo (§5 regra 5): expira sozinho. No app real o host agenda
    // o timeout no serviço; aqui a coroutine só espera e reaplica o evento.
    LaunchedEffect(tick) {
        val restanteMs = policy.aoVivoAteMs - System.currentTimeMillis()
        if (restanteMs > 0) {
            delay(restanteMs)
            aplicarEvento(TrackingEvent.AoVivoExpirou, "AoVivoExpirou")
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { CabecalhoJornada(policy.estado, policy.emReserva, pontosNaFila, bateria) }

        item {
            Button(
                onClick = {
                    jornadaAtiva = !jornadaAtiva
                    if (jornadaAtiva) {
                        aplicarEvento(TrackingEvent.JornadaIniciada, "JornadaIniciada")
                    } else {
                        aplicarEvento(TrackingEvent.JornadaEncerrada, "JornadaEncerrada")
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (jornadaAtiva) "Encerrar jornada" else "Iniciar jornada")
            }
        }

        item {
            Text(
                "Eventos nativos (simulados nesta fase)",
                style = MaterialTheme.typography.titleSmall,
                color = CorTextoSuave,
            )
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BotaoSimulado(
                        texto = if (movendo) "Movimento ✗" else "Movimento ✓",
                        modifier = Modifier.weight(1f),
                    ) {
                        movendo = !movendo
                        aplicarEvento(TrackingEvent.MovimentoDetectado(movendo), "MovimentoDetectado($movendo)")
                    }
                    BotaoSimulado("Ao vivo 90s", Modifier.weight(1f)) {
                        aplicarEvento(TrackingEvent.AoVivoSolicitado(ttlMs = 90_000), "AoVivoSolicitado(90s)")
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BotaoSimulado("Cheguei na parada", Modifier.weight(1f)) {
                        aplicarEvento(TrackingEvent.ChegouNaParada, "ChegouNaParada")
                    }
                    BotaoSimulado("Saiu da parada", Modifier.weight(1f)) {
                        // sair da parada implica voltar a se mover — mantém o toggle coerente
                        movendo = true
                        aplicarEvento(TrackingEvent.SaiuDaParada, "SaiuDaParada")
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BotaoSimulado(
                        // toggle: entra na reserva e volta (a policy só sai da reserva
                        // por evento de bateria — sem isso o esqueleto travaria nela)
                        texto = if (emReservaSimulada) "Bateria 87%" else "Bateria 10%",
                        modifier = Modifier.weight(1f),
                    ) {
                        emReservaSimulada = !emReservaSimulada
                        bateria = if (emReservaSimulada) 0.10f else 0.87f
                        aplicarEvento(TrackingEvent.NivelBateria(bateria), "NivelBateria($bateria)")
                    }
                    Spacer(Modifier.weight(1f))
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
                    // o geofence real dispara exatamente este evento na chegada
                    aplicarEvento(TrackingEvent.ChegouNaParada, "ChegouNaParada(#${parada.ordem})")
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
        if (logAcoes.isEmpty()) {
            item {
                Text(
                    "Nenhum evento aplicado — toque em \"Iniciar jornada\".",
                    style = MaterialTheme.typography.bodySmall,
                    color = CorTextoSuave,
                )
            }
        } else {
            items(logAcoes) { linha ->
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
    bateria: Float,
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
            val bateriaPct = (bateria * 100).roundToInt()
            Text(
                "Bateria $bateriaPct%" + if (emReserva) " · reserva" else "",
                style = MaterialTheme.typography.bodySmall,
                color = if (emReserva) CorReserva else CorTextoSuave,
            )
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
private fun BotaoSimulado(texto: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    OutlinedButton(onClick = onClick, modifier = modifier) {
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

private fun formatarComando(cmd: TrackingCommand): String = when (cmd) {
    is TrackingCommand.LigarGps -> {
        val extra = if (cmd.config.uploadImediato) " · upload imediato" else ""
        "LigarGps(${cmd.config.timeIntervalS}s ${cmd.config.accuracy}$extra)"
    }
    is TrackingCommand.DesligarGps -> "DesligarGps"
    is TrackingCommand.EnviarBatch -> "EnviarBatch(${cmd.motivo})"
}

private fun horaAgora(): String =
    DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault()).format(Instant.now())
