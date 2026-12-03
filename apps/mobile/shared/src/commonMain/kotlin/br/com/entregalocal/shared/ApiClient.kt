package br.com.entregalocal.shared

import io.ktor.client.*
import io.ktor.client.call.*
import io.ktor.client.plugins.contentnegotiation.*
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.serialization.kotlinx.json.*
import kotlinx.serialization.json.Json

/**
 * Courier app HTTP client (shared KMP — Ktor multiplatform).
 * baseURL: 10.0.2.2 points to the host in the Android emulator; physical
 * devices use the LAN IP (BuildConfig/local.properties later).
 */
class ApiClient(
    baseUrl: String = "http://10.0.2.2:3000",
    client: HttpClient = HttpClient {
        install(ContentNegotiation) {
            json(Json { ignoreUnknownKeys = true; explicitNulls = false })
        }
    },
) {
    private val http = client
    private val base = baseUrl.trimEnd('/')

    /** Local point queue: production uses SQLDelight; interface for swapping implementations. */
    interface PointStore {
        suspend fun add(point: TelemetryPoint)
        suspend fun take(max: Int): List<TelemetryPoint>
        suspend fun clear(n: Int)
        suspend fun size(): Int
    }

    suspend fun todayRoute(courierId: String): Route? {
        val resp: HttpResponse = http.get("$base/couriers/$courierId/today-route")
        if (resp.status.value == 200) return resp.body<Route>()
        return null // 204/empty = no route today
    }

    suspend fun sendConsent(courierId: String, consent: Boolean): Courier =
        http.patch("$base/couriers/$courierId/consent") {
            setBody(mapOf("consent" to consent))
        }.body()

    /** Batch upload — the sole telemetry submission format (docs/architecture-concept.md §5). */
    suspend fun uploadTelemetry(courierId: String, routeId: String?, points: List<TelemetryPoint>): Boolean {
        if (points.isEmpty()) return true
        val resp = http.post("$base/telemetry/batch") {
            setBody(TelemetryBatch(courierId, routeId, points))
        }
        return resp.status.value == 200
    }
}
