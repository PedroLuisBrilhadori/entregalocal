# iOS (fase 2)

App Swift/SwiftUI consumindo a lib compartilhada `../shared` (KMP). **Nada
aqui está implementado** — este documento descreve como o consumo vai
acontecer quando a fase 2 abrir. Decisão de fundo (UI nativa dupla, sem
Compose Multiplatform): [`../../../docs/decisao-mobile-kmp.md`](../../../docs/decisao-mobile-kmp.md).

## Como o shared chega no Xcode

Os targets Kotlin/Native **já estão declarados** em `../shared/build.gradle.kts`
(`iosX64` para simulador, `iosArm64` para device). Na fase 2, o Xcode consome
o framework Kotlin por um destes caminhos (definir na abertura da fase):

1. **CocoaPods** (`kotlin("native.cocoapods")` no shared) — o caminho mais
   comum: gera um pod `shared` que o `.xcworkspace` referencia; build do
   framework vira passo do `pod install`.
2. **Framework direto** — task `:shared:linkDebugFrameworkIosArm64` /
   `:shared:linkReleaseFrameworkIos*` + script de build phase que copia o
   `.framework` (ou `.xcframework` com `lipo`) para o app.

## Adapters expect/actual (plano)

A divisão é a mesma do Android: **toda decisão de taxa/estado fica no
`TrackingPolicy` (shared, puro, testado em commonTest); o iOS só executa
comandos e reporta eventos.**

| Evento da policy | Adapter iOS |
|---|---|
| `MovimentoDetectado(movendo)` | `CMMotionActivityManager` (automotive/running vs stationary) — acelerômetro ~grátis, liga GPS só com veículo em movimento |
| `ChegouNaParada` / `SaiuDaParada` | `CLLocationManager.startMonitoring(for: CLCircularRegion)` — geofence raio ~100 m, o SO acorda o app, zero polling |
| `NivelBateria(nivel)` | `UIDevice.current.batteryLevel` + `batteryState` (reportar em eventos relevantes) |
| `AoVivoSolicitado(ttl)` / `AoVivoExpirou` | push silencioso (APNs) ou websocket → aplica o evento e agenda o timeout do TTL (DispatchSourceTimer) |
| `JornadaIniciada` / `JornadaEncerrada` | UI + ciclo de vida do foreground (ver abaixo) |

Comandos → execução nativa:

- `LigarGps(config)` → `CLLocationManager` com `desiredAccuracy`/`distanceFilter`
  mapeados de `TrackingConfig` (usar *significant location changes* como base,
  GPS fino só em `AO_VIVO` — §5 regra 2: nunca GPS cru).
- `DesligarGps` → `stopUpdatingLocation()` (geofences continuam monitorando).
- `EnviarBatch(motivo)` → upload da fila local (`PointStore`; SQLDelight na
  produção) — nunca request por ponto.

## Background modes

- `location` no `Info.plist` + `allowsBackgroundLocationUpdates` — só durante
  a jornada (§5 regra 6: transparência e confiabilidade, morto no fim do
  expediente).
- Geofences (`CLRegion`) e activity recognition sobrevivem com o app suspenso;
  o SO reacorda o processo nos limites de região — é o que sustenta `PARADO`
  com 0 GPS.

## Referências

- `docs/decisao-mobile-kmp.md` — decisão KMP e divisão de camadas
- `docs/concepcao.md` §5 — rastreio econômico (requisito de nível 0)
- `../android/` — app Android de referência (mesma policy, adapters nativos)
