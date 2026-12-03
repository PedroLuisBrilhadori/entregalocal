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
        suspend fun add(ponto: PontoTelemetria)
        suspend fun take(max: Int): List<PontoTelemetria>
        suspend fun clear(n: Int)
        suspend fun size(): Int
    }

    suspend fun rotaHoje(entregadorId: String): Rota? {
        val resp: HttpResponse = http.get("$base/entregadores/$entregadorId/rota-hoje")
        if (resp.status.value == 200) return resp.body<Rota>()
        return null // 204/empty = no route today
    }

    suspend fun enviarConsentimento(entregadorId: String, consentir: Boolean): Entregador =
        http.patch("$base/entregadores/$entregadorId/consentimento") {
            setBody(mapOf("consentir" to consentir))
        }.body()

    /** Batch upload — the sole telemetry submission format (concepcao §5). */
    suspend fun uploadTelemetria(entregadorId: String, rotaId: String?, pontos: List<PontoTelemetria>): Boolean {
        if (pontos.isEmpty()) return true
        val resp = http.post("$base/telemetria/batch") {
            setBody(TelemetriaBatch(entregadorId, rotaId, pontos))
        }
        return resp.status.value == 200
    }
}
