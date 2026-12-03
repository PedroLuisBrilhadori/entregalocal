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

private val ColorStopped = Color(0xFF9E9E9E) // gray
private val ColorMoving = Color(0xFF4FC3F7) // blue
private val ColorLive = Color(0xFF81C784) // green
private val ColorReserve = Color(0xFFFFB74D) // orange
private val ColorMutedText = Color(0xFF9AA4AD)

private val DarkColorScheme = darkColorScheme(
    background = Color(0xFF101418),
    surface = Color(0xFF161B20),
    surfaceVariant = Color(0xFF1D242B),
    primary = ColorMoving,
    onPrimary = Color(0xFF06222E),
    onBackground = Color(0xFFE4E9ED),
    onSurface = Color(0xFFE4E9ED),
)

class MainActivity : ComponentActivity() {

    // Permission flow via ActivityResult (same semantics as
    // ActivityCompat.requestPermissions, without a manual request code).
    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        if (grants.values.all { it }) {
            TrackingBus.log("permissions granted — starting shift service")
            startShiftService()
        } else {
            val denied = grants.filterValues { !it }.keys.joinToString { it.substringAfterLast('.') }
            TrackingBus.log("permissions DENIED ($denied) — shift not started")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = DarkColorScheme) {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    ShiftScreen(
                        onStart = ::requestPermissionsAndStart,
                        onEnd = ::endShift,
                        onDebugEvent = ::sendDebugEvent,
                    )
                }
            }
        }
    }

    // ---- tracking permissions (§5) ----

    /** FINE+COARSE for Fused/Geofence; ACTIVITY_RECOGNITION (29+) enables GPS on
     *  motion; POST_NOTIFICATIONS (33+) for the foreground service notification. */
    private fun requiredPermissions(): List<String> = buildList {
        add(Manifest.permission.ACCESS_FINE_LOCATION)
        add(Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) add(Manifest.permission.ACTIVITY_RECOGNITION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) add(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun requestPermissionsAndStart() {
        val pending = requiredPermissions()
            .filter { ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED }
        if (pending.isEmpty()) {
            startShiftService()
        } else {
            TrackingBus.log("requesting permissions: ${pending.joinToString { it.substringAfterLast('.') }}")
            permissionLauncher.launch(pending.toTypedArray())
        }
    }

    // ---- service control (no simulation — real event source) ----

    private fun startShiftService() {
        val intent = Intent(this, TrackingForegroundService::class.java)
            .setAction(TrackingForegroundService.ACTION_START_SHIFT)
        ContextCompat.startForegroundService(this, intent)
    }

    /** Stops via stopService: the service's onDestroy applies ShiftEnded
     *  (final SendBatch) and disarms GPS/geofences/activity. */
    private fun endShift() {
        stopService(Intent(this, TrackingForegroundService::class.java))
    }

    /** Test buttons: force events on the policy that normally arrive from
     *  geofence/activity/push. Only take effect while the shift is active. */
    private fun sendDebugEvent(action: String) {
        if (!TrackingBus.state.value.shiftActive) {
            TrackingBus.log("debug event ignored — shift is not active")
            return
        }
        startService(Intent(this, TrackingForegroundService::class.java).setAction(action))
    }
}

// ---- mocks (display only; the REAL stop list comes with login/route) ----

/** Route stop for display; status advances locally only ("pending|arrived|delivered"). */
private data class MockStop(
    val sequence: Int,
    val customer: String,
    val address: String,
    val etaMin: Int,
    val status: String,
)

/** Mock route with plausible Cravinhos/SP addresses — fake data, UI only. */
private fun mockCravinhosStops(): List<MockStop> = listOf(
    MockStop(1, "Padaria Pão Quente", "Rua Barão do Rio Branco, 122 · Centro", 6, "pending"),
    MockStop(2, "Farmácia Vida", "Av. Francisca de Azevedo, 455 · Centro", 9, "pending"),
    MockStop(3, "Mercadinho do Zé", "Rua Álvares Cabral, 78 · Vila Ruiz", 14, "pending"),
    MockStop(4, "Dona Marta", "Rua Duque de Caxias, 310 · Jardim Irapé", 18, "pending"),
    MockStop(5, "Auto Peças Cravinhos", "Av. dos Trabalhadores, 1200 · Parque Industrial", 23, "pending"),
)

// ---- main screen ----

@Composable
private fun ShiftScreen(
    onStart: () -> Unit,
    onEnd: () -> Unit,
    onDebugEvent: (String) -> Unit,
) {
    // REAL state coming from the service: TrackingPolicy runs inside
    // TrackingForegroundService and publishes to TrackingBus — the UI only observes.
    val ui by TrackingBus.state.collectAsState()

    var stops by remember { mutableStateOf(mockCravinhosStops()) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ShiftHeader(ui.state, ui.inReserve, ui.pointsInQueue, ui.battery, ui.liveUntilMs) }

        item {
            Button(
                onClick = { if (ui.shiftActive) onEnd() else onStart() },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (ui.shiftActive) "End shift" else "Start shift")
            }
        }

        item {
            Text(
                "Forced events (debug) — real ones come from geofence/activity/battery",
                style = MaterialTheme.typography.titleSmall,
                color = ColorMutedText,
            )
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    DebugButton("Live 90s", Modifier.weight(1f), ui.shiftActive) {
                        // TODO(phase 2): live mode arrives via dashboard push, not a button
                        onDebugEvent(TrackingForegroundService.ACTION_LIVE_EVENT)
                    }
                    Spacer(Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    DebugButton("Arrived (debug)", Modifier.weight(1f), ui.shiftActive) {
                        onDebugEvent(TrackingForegroundService.ACTION_ARRIVED_EVENT)
                    }
                    DebugButton("Departed (debug)", Modifier.weight(1f), ui.shiftActive) {
                        onDebugEvent(TrackingForegroundService.ACTION_DEPARTED_EVENT)
                    }
                }
            }
        }

        item {
            Text("Today's stops", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        }
        items(stops) { stop ->
            StopCard(
                stop = stop,
                onArrived = {
                    stops = stops.map {
                        if (it.sequence == stop.sequence && it.status == "pending") it.copy(status = "arrived") else it
                    }
                    // same event that geofence fires automatically (100 m radius)
                    onDebugEvent(TrackingForegroundService.ACTION_ARRIVED_EVENT)
                },
                onDelivered = {
                    stops = stops.map {
                        if (it.sequence == stop.sequence && it.status == "arrived") it.copy(status = "delivered") else it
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
                    color = ColorMutedText,
                )
            }
        } else {
            items(ui.log) { line ->
                Text(
                    line,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 12.sp,
                    color = ColorMutedText,
                )
            }
        }
    }
}

// ---- components ----

@Composable
private fun ShiftHeader(
    state: TrackingState,
    inReserve: Boolean,
    pointsInQueue: Int,
    battery: Float?,
    liveUntilMs: Long,
) {
    val config = TRACKING_CONFIGS[state]
    val gpsDescription = config
        ?.let { c ->
            "GPS on · 1 point/${c.timeIntervalS}s · ${c.accuracy}" +
                if (c.immediateUpload) " · immediate upload" else ""
        }
        ?: "GPS off · geofence handles arrival"

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            "Today's shift",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold,
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Surface(color = stateColor(state), shape = RoundedCornerShape(6.dp)) {
                Text(
                    stateName(state),
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    color = Color(0xFF0B0E11),
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp,
                )
            }
            val batteryPct = battery?.let { (it * 100).roundToInt() }?.toString() ?: "--"
            Text(
                "Battery $batteryPct%" + if (inReserve) " · reserve" else "",
                style = MaterialTheme.typography.bodySmall,
                color = if (inReserve) ColorReserve else ColorMutedText,
            )
            if (liveUntilMs > 0 && state == TrackingState.LIVE) {
                Text(
                    "until ${formatTime(liveUntilMs)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = ColorLive,
                )
            }
        }
        Text(gpsDescription, style = MaterialTheme.typography.bodySmall, color = ColorMutedText)
        Text(
            "$pointsInQueue points in queue",
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun DebugButton(text: String, modifier: Modifier = Modifier, enabled: Boolean, onClick: () -> Unit) {
    OutlinedButton(onClick = onClick, modifier = modifier, enabled = enabled) {
        Text(text, maxLines = 1)
    }
}

@Composable
private fun StopCard(stop: MockStop, onArrived: () -> Unit, onDelivered: () -> Unit) {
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
                Text("#${stop.sequence} · ${stop.customer}", fontWeight = FontWeight.SemiBold)
                Text(stop.address, style = MaterialTheme.typography.bodySmall, color = ColorMutedText)
                Text(
                    "ETA ${stop.etaMin} min · ${stop.status}",
                    style = MaterialTheme.typography.bodySmall,
                    color = if (stop.status == "delivered") ColorLive else ColorMutedText,
                )
            }
            Spacer(Modifier.width(10.dp))
            when (stop.status) {
                "pending" -> Button(onClick = onArrived) { Text("Arrived") }
                "arrived" -> Button(onClick = onDelivered) { Text("Delivered") }
                else -> Text("✓", color = ColorLive, fontWeight = FontWeight.Bold, fontSize = 18.sp)
            }
        }
    }
}

// ---- helpers ----

private fun stateColor(state: TrackingState): Color = when (state) {
    TrackingState.STOPPED -> ColorStopped
    TrackingState.MOVING -> ColorMoving
    TrackingState.LIVE -> ColorLive
    TrackingState.RESERVE -> ColorReserve
}

private fun stateName(state: TrackingState): String = when (state) {
    TrackingState.STOPPED -> "STOPPED"
    TrackingState.MOVING -> "MOVING"
    TrackingState.LIVE -> "LIVE"
    TrackingState.RESERVE -> "RESERVE"
}

private val timeFormat = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault())

private fun formatTime(epochMs: Long): String = timeFormat.format(Instant.ofEpochMilli(epochMs))
