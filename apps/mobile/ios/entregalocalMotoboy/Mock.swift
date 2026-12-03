import CoreLocation
import Foundation

// Display/geofence mocks — SAME data as the Android app
// (MainActivity.mockCravinhosStops and TrackingForegroundService.MOCK_STOPS).
// TODO(phase 2): real list via ApiClient.todayRoute(courierId:) with login.

/// Route stop for display; status advances locally only ("pending|arrived|delivered").
struct MockStop: Identifiable, Equatable {
    let sequence: Int
    let customer: String
    let address: String
    let etaMin: Int
    var status: String // pending|arrived|delivered

    var id: Int { sequence }

    /// Same local transition as Android: only pending→arrived→delivered.
    func withStatus(_ next: String) -> MockStop {
        MockStop(sequence: sequence, customer: customer, address: address, etaMin: etaMin, status: next)
    }
}

/// Mock route with plausible Cravinhos/SP addresses — fake data, UI only.
func mockCravinhosStops() -> [MockStop] {
    [
        MockStop(sequence: 1, customer: "Padaria Pão Quente", address: "Rua Barão do Rio Branco, 122 · Centro", etaMin: 6, status: "pending"),
        MockStop(sequence: 2, customer: "Farmácia Vida", address: "Av. Francisca de Azevedo, 455 · Centro", etaMin: 9, status: "pending"),
        MockStop(sequence: 3, customer: "Mercadinho do Zé", address: "Rua Álvares Cabral, 78 · Vila Ruiz", etaMin: 14, status: "pending"),
        MockStop(sequence: 4, customer: "Dona Marta", address: "Rua Duque de Caxias, 310 · Jardim Irapé", etaMin: 18, status: "pending"),
        MockStop(sequence: 5, customer: "Auto Peças Cravinhos", address: "Av. dos Trabalhadores, 1200 · Parque Industrial", etaMin: 23, status: "pending"),
    ]
}

/// Coordinates for the SAME 5 stops from Android (TrackingForegroundService.MOCK_STOPS):
/// downtown Cravinhos/SP (-21.3414, -47.2831), a few hundred meters apart.
/// Armed as geofences (100 m radius) at the start of the shift.
let MOCK_CRAVINHOS_COORDS: [CLLocationCoordinate2D] = [
    CLLocationCoordinate2D(latitude: -21.3403, longitude: -47.2825),
    CLLocationCoordinate2D(latitude: -21.3389, longitude: -47.2861),
    CLLocationCoordinate2D(latitude: -21.3447, longitude: -47.2805),
    CLLocationCoordinate2D(latitude: -21.3355, longitude: -47.2790),
    CLLocationCoordinate2D(latitude: -21.3490, longitude: -47.2905),
]
