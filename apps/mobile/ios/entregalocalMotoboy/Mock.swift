import CoreLocation
import Foundation

// Display/geofence mocks — SAME data as the Android app
// (MainActivity.paradasMockCravinhos and TrackingForegroundService.PARADAS_MOCK).
// TODO(fase 2): real list via ApiClient.rotaHoje(entregadorId:) with login.

/// Route stop for display; status advances locally only ("pendente|chegou|entregue").
struct ParadaMock: Identifiable, Equatable {
    let ordem: Int
    let cliente: String
    let endereco: String
    let etaMin: Int
    var status: String // pendente|chegou|entregue

    var id: Int { ordem }

    /// Same local transition as Android: only pendente→chegou→entregue.
    func comStatus(_ novo: String) -> ParadaMock {
        ParadaMock(ordem: ordem, cliente: cliente, endereco: endereco, etaMin: etaMin, status: novo)
    }
}

/// Mock route with plausible Cravinhos/SP addresses — fake data, UI only.
func paradasMockCravinhos() -> [ParadaMock] {
    [
        ParadaMock(ordem: 1, cliente: "Padaria Pão Quente", endereco: "Rua Barão do Rio Branco, 122 · Centro", etaMin: 6, status: "pendente"),
        ParadaMock(ordem: 2, cliente: "Farmácia Vida", endereco: "Av. Francisca de Azevedo, 455 · Centro", etaMin: 9, status: "pendente"),
        ParadaMock(ordem: 3, cliente: "Mercadinho do Zé", endereco: "Rua Álvares Cabral, 78 · Vila Ruiz", etaMin: 14, status: "pendente"),
        ParadaMock(ordem: 4, cliente: "Dona Marta", endereco: "Rua Duque de Caxias, 310 · Jardim Irapé", etaMin: 18, status: "pendente"),
        ParadaMock(ordem: 5, cliente: "Auto Peças Cravinhos", endereco: "Av. dos Trabalhadores, 1200 · Parque Industrial", etaMin: 23, status: "pendente"),
    ]
}

/// Coordinates for the SAME 5 stops from Android (TrackingForegroundService.PARADAS_MOCK):
/// downtown Cravinhos/SP (-21.3414, -47.2831), a few hundred meters apart.
/// Armed as geofences (100 m radius) at the start of the shift.
let PARADAS_MOCK_CRAVINHOS: [CLLocationCoordinate2D] = [
    CLLocationCoordinate2D(latitude: -21.3403, longitude: -47.2825),
    CLLocationCoordinate2D(latitude: -21.3389, longitude: -47.2861),
    CLLocationCoordinate2D(latitude: -21.3447, longitude: -47.2805),
    CLLocationCoordinate2D(latitude: -21.3355, longitude: -47.2790),
    CLLocationCoordinate2D(latitude: -21.3490, longitude: -47.2905),
]
