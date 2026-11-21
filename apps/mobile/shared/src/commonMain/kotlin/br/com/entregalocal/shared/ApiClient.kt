package br.com.entregalocal.shared

import io.ktor.client.*
import io.ktor.client.call.*
import io.ktor.client.plugins.contentnegotiation.*
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.serialization.kotlinx.json.*
import kotlinx.serialization.json.Json

/**
 * Cliente HTTP do app do motoboy (shared KMP — Ktor multiplataforma).
 * baseURL: 10.0.2.2 aponta pro host no emulador Android; device físico
 * usa o IP da rede (BuildConfig/local.properties depois).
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

    /** Fila local de pontos: produção usa SQLDelight; interface p/ trocar. */
    interface PointStore {
        suspend fun add(ponto: PontoTelemetria)
        suspend fun take(max: Int): List<PontoTelemetria>
        suspend fun clear(n: Int)
        suspend fun size(): Int
    }

    suspend fun rotaHoje(entregadorId: String): Rota? {
        val resp: HttpResponse = http.get("$base/entregadores/$entregadorId/rota-hoje")
        if (resp.status.value == 200) return resp.body<Rota>()
        return null // 204/vazio = sem rota hoje
    }

    suspend fun enviarConsentimento(entregadorId: String, consentir: Boolean): Entregador =
        http.patch("$base/entregadores/$entregadorId/consentimento") {
            setBody(mapOf("consentir" to consentir))
        }.body()

    /** Upload do batch — único formato de envio de telemetria (concepção §5). */
    suspend fun uploadTelemetria(entregadorId: String, rotaId: String?, pontos: List<PontoTelemetria>): Boolean {
        if (pontos.isEmpty()) return true
        val resp = http.post("$base/telemetria/batch") {
            setBody(TelemetriaBatch(entregadorId, rotaId, pontos))
        }
        return resp.status.value == 200
    }
}
