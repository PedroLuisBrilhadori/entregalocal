package br.com.entregalocal.shared

import kotlinx.serialization.Serializable

/**
 * EXACT mirror of the NestJS API DTOs (apps/api/src/modules/<mod>/dtos) —
 * single contract across frontends (workspace cross-app rule). If it changes
 * there, it changes here.
 */

@Serializable
data class Order(
    val id: String,
    val companyId: String,
    val customerName: String,
    val customerPhone: String,
    val addressText: String,
    val lat: Double? = null,
    val lon: Double? = null,
    val amountToCollect: Double? = null,
    val notes: String? = null,
    val status: String, // created|assigned|picked_up|in_transit|delivered|failed
    val routeId: String? = null,
    val courierId: String? = null,
    val createdAt: String,
)

@Serializable
data class RouteStop(
    val id: String,
    val routeId: String,
    val orderId: String,
    val sequence: Int,
    val etaMin: Int? = null,
    val status: String, // pending|en_route|arrived|delivered|failed
    val order: Order? = null,
)

@Serializable
data class Route(
    val id: String,
    val companyId: String,
    val courierId: String,
    val date: String,
    val status: String, // planned|in_progress|completed
    val stops: List<RouteStop> = emptyList(),
    val createdAt: String? = null,
)

@Serializable
data class Courier(
    val id: String,
    val companyId: String,
    val name: String,
    val phone: String,
    val vehicle: String, // motorcycle|bicycle|car
    val status: String,  // offline|available|on_route
    val locationConsent: Boolean,
)

// ---- telemetry (batch — never one request per point) ----

@Serializable
data class TelemetryPoint(
    val lat: Double,
    val lon: Double,
    val speedKmh: Double? = null,
    /** 0..1 — feeds the per-shift battery report */
    val batteryLevel: Double? = null,
    val accuracyM: Double? = null,
    /** TrackingPolicy state at capture time */
    val state: String? = null,
    /** device epoch ms */
    val capturedAt: Long,
)

@Serializable
data class TelemetryBatch(
    val courierId: String,
    val routeId: String? = null,
    val points: List<TelemetryPoint>,
)
