import CoreLocation
import Foundation

// Mocks de exibição/geofence — MESMOS dados do app Android
// (MainActivity.paradasMockCravinhos e TrackingForegroundService.PARADAS_MOCK).
// TODO(fase 2): lista real via ApiClient.rotaHoje(entregadorId:) com login.

/// Parada da rota para exibição; status avança só localmente ("pendente|chegou|entregue").
struct ParadaMock: Identifiable, Equatable {
    let ordem: Int
    let cliente: String
    let endereco: String
    let etaMin: Int
    var status: String // pendente|chegou|entregue

    var id: Int { ordem }

    /// Mesma transição local do Android: só pendente→chegou→entregue.
    func comStatus(_ novo: String) -> ParadaMock {
        ParadaMock(ordem: ordem, cliente: cliente, endereco: endereco, etaMin: etaMin, status: novo)
    }
}

/// Rota mock com endereços plausíveis de Cravinhos/SP — dados falsos, só para a UI.
func paradasMockCravinhos() -> [ParadaMock] {
    [
        ParadaMock(ordem: 1, cliente: "Padaria Pão Quente", endereco: "Rua Barão do Rio Branco, 122 · Centro", etaMin: 6, status: "pendente"),
        ParadaMock(ordem: 2, cliente: "Farmácia Vida", endereco: "Av. Francisca de Azevedo, 455 · Centro", etaMin: 9, status: "pendente"),
        ParadaMock(ordem: 3, cliente: "Mercadinho do Zé", endereco: "Rua Álvares Cabral, 78 · Vila Ruiz", etaMin: 14, status: "pendente"),
        ParadaMock(ordem: 4, cliente: "Dona Marta", endereco: "Rua Duque de Caxias, 310 · Jardim Irapé", etaMin: 18, status: "pendente"),
        ParadaMock(ordem: 5, cliente: "Auto Peças Cravinhos", endereco: "Av. dos Trabalhadores, 1200 · Parque Industrial", etaMin: 23, status: "pendente"),
    ]
}

/// Coordenadas das MESMAS 5 paradas do Android (TrackingForegroundService.PARADAS_MOCK):
/// centro de Cravinhos/SP (-21.3414, -47.2831), a algumas centenas de metros entre si.
/// Viram geofences (raio 100 m) armados no início da jornada.
let PARADAS_MOCK_CRAVINHOS: [CLLocationCoordinate2D] = [
    CLLocationCoordinate2D(latitude: -21.3403, longitude: -47.2825),
    CLLocationCoordinate2D(latitude: -21.3389, longitude: -47.2861),
    CLLocationCoordinate2D(latitude: -21.3447, longitude: -47.2805),
    CLLocationCoordinate2D(latitude: -21.3355, longitude: -47.2790),
    CLLocationCoordinate2D(latitude: -21.3490, longitude: -47.2905),
]
