package br.com.entregalocal.shared

import kotlinx.serialization.Serializable

/**
 * Espelho EXATO dos DTOs da API NestJS (apps/api/src/modules/<mod>/dtos) —
 * contrato único das frentes (regra cross-app do workspace). Mudou lá,
 * muda aqui.
 */

@Serializable
data class Pedido(
    val id: String,
    val empresaId: String,
    val clienteNome: String,
    val clienteTelefone: String,
    val enderecoTexto: String,
    val lat: Double? = null,
    val lon: Double? = null,
    val valorCobrar: Double? = null,
    val obs: String? = null,
    val status: String, // criado|atribuido|coletado|a_caminho|entregue|falhou
    val rotaId: String? = null,
    val entregadorId: String? = null,
    val createdAt: String,
)

@Serializable
data class RotaParada(
    val id: String,
    val rotaId: String,
    val pedidoId: String,
    val ordem: Int,
    val etaMin: Int? = null,
    val status: String, // pendente|em_rota|chegou|entregue|falhou
    val pedido: Pedido? = null,
)

@Serializable
data class Rota(
    val id: String,
    val empresaId: String,
    val entregadorId: String,
    val data: String,
    val status: String, // planejada|em_andamento|concluida
    val paradas: List<RotaParada> = emptyList(),
    val createdAt: String? = null,
)

@Serializable
data class Entregador(
    val id: String,
    val empresaId: String,
    val nome: String,
    val telefone: String,
    val veiculo: String, // moto|bicicleta|carro
    val status: String,  // offline|disponivel|em_rota
    val consentimentoLocalizacao: Boolean,
)

// ---- telemetria (batch — nunca request por ponto) ----

@Serializable
data class PontoTelemetria(
    val lat: Double,
    val lon: Double,
    val velocidadeKmh: Double? = null,
    /** 0..1 — alimenta o relatório de bateria por jornada */
    val nivelBateria: Double? = null,
    val precisaoM: Double? = null,
    /** estado da TrackingPolicy no momento da captura */
    val estado: String? = null,
    /** epoch ms do aparelho */
    val capturadoEm: Long,
)

@Serializable
data class TelemetriaBatch(
    val entregadorId: String,
    val rotaId: String? = null,
    val pontos: List<PontoTelemetria>,
)
