# iOS — app do motoboy (SwiftUI + shared KMP)

App Swift/SwiftUI que consome a lib compartilhada `../shared` (KMP) via
CocoaPods — espelho do app Android (`../android`): mesma `TrackingPolicy`
como fonte de verdade, adapters nativos iOS (CoreLocation, CoreMotion,
UIDevice) e mesma tela "Jornada de hoje" (dark). Decisão de fundo:
[`../../../docs/decisao-mobile-kmp.md`](../../../docs/decisao-mobile-kmp.md)
· regras de bateria: [`../../../docs/concepcao.md`](../../../docs/concepcao.md) §5.

Divisão (idêntica ao Android): **toda decisão de taxa/estado fica na
`TrackingPolicy` (shared, pura, testada em commonTest); o iOS só reporta
eventos e executa comandos.**

| Evento da policy | Adapter iOS (`IosTrackingService.swift`) |
|---|---|
| `MovimentoDetectado(movendo)` | `CMMotionActivityManager` — automotive/cycling/walking/running = movendo; stationary prolongado (2 leituras) = parou |
| `ChegouNaParada` / `SaiuDaParada` | `CLCircularRegion` raio 100 m nas (mock de Cravinhos) — `didEnterRegion`/`didExitRegion`, zero polling |
| `NivelBateria(nivel)` | `UIDevice.batteryLevel` + notificações de level/state (dedupe 1%) |
| `AoVivoSolicitado(ttl)` / `AoVivoExpirou` | botão debug (fase 2: push do dashboard) + `DispatchQueue.main.asyncAfter` p/ expiração |
| `JornadaIniciada` / `JornadaEncerrada` | botões da UI |

Comandos → execução nativa:

- `LigarGps(config)` → `startUpdatingLocation()` com `desiredAccuracy`
  HundredMeters (≈BALANCED) / Best (só AO_VIVO). **Amostragem por tempo**:
  o `CLLocationManager` NÃO tem intervalo (ao contrário do Fused Android) —
  recebemos updates e `didUpdateLocations` descarta fixes antes do intervalo
  do estado (20 s/5 s/60 s).
- `DesligarGps` → `stopUpdatingLocation()` (geofences seguem).
- `EnviarBatch(motivo)` → upload peek+ack da fila (`TrackingStore`, cap
  1000); janela periódica de 3 min. Nunca request por ponto.

## Passos no Mac mini (primeira vez)

Pré-requisitos: Xcode 15+ (iOS 16 SDK), [XcodeGen](https://github.com/yonaskolb/XcodeGen)
(`brew install xcodegen`), CocoaPods (`brew install cocoapods`), JDK 17+
(Genle/Gradle rodam o build do framework Kotlin).

```bash
# 1. gera shared/shared.podspec + framework dummy (Gradle/Kotlin-Native)
cd apps/mobile
./gradlew :shared:podspec

# 2. gera o .xcodeproj a partir do project.yml
cd ios
xcodegen

# 3. integra o pod `shared` e cria o .xcworkspace
pod install

# 4. abrir o WORKSPACE (não o .xcodeproj — os pods estão no workspace)
open entregalocalMotoboy.xcworkspace
```

> A ordem importa: `pod install` precisa do `.xcodeproj` que o `xcodegen`
> gera (o Podfile referencia o target `entregalocalMotoboy`). Depois de
> qualquer edição no `project.yml`, repetir `xcodegen && pod install` —
> ambos os artefatos são gerados e estão no `.gitignore`.

Ao buildar no Xcode, o pod `shared` invoca o Gradle sozinho (fase de script
do podspec) para compilar o framework Kotlin — o primeiro build demora.

## Assinatura

- `project.yml` usa `CODE_SIGN_STYLE: Automatic`. No Xcode: target
  `entregalocalMotoboy` → Signing & Capabilities → selecionar o **Team**
  (o bundle id `br.com.entregalocal.motoboy` é fixo no project.yml).
- Simulador não pede assinatura; device físico sim.

## API local (dev)

O `ApiClient` do shared aponta para `http://localhost:3000` por padrão no iOS
(`Constantes.baseUrlDev` em `IosTrackingService.swift`):

- **Simulador**: `localhost` é a própria máquina do Mac — rodar a API
  (`docker:up` do repositório da API) direto nela. ATS está aberto só para
  rede local (`NSAllowsLocalNetworking` no Info.plist).
- **Device físico**: trocar pelo IP da rede (ex. `http://192.168.x.x:3000`).
- Produção: HTTPS (remover a exceção ATS de rede local).

## O que testar primeiro (simulador)

1. **Jornada inicia** — botão "Iniciar jornada" → prompt de localização
   (While Using + upgrade Always) → log mostra `JornadaIniciada →
   DesligarGps` (PARADO não tem config; geofences armados).
2. **Banner muda com movimento** — no simulador sem CoreMotion, usar os
   botões "Sai (debug)"/"Cheguei (debug)" → `EM MOVIMENTO` (azul) ↔ `PARADO`
   (cinza). Em device físico: sair de moto/carro reativo sozinho.
3. **Geofence no simulador** — com a jornada ativa:
   `Features > Location > Freeway` (ou City Run) — o percurso do simulador
   cruza as coordenadas mock de Cravinhos? As paradas mock ficam em
   Cravinhos/SP; o Freeway é Cupertino — o geofence real dispara em device
   físico. No simulador, validar o fluxo com "Cheguei (debug)" (mesmo evento)
   e/ou simular localização custom (`Features > Location > Custom Location…`
   com `-21.3403, -47.2825` → armar e mover p/ fora/fora).
4. **Ao vivo 90s** — "Ao vivo 90s" → verde `AO VIVO`, conta "até hh:mm:ss",
   expira sozinho → volta ao estado anterior.
5. **Fila e upload** — pontos acumulam ("N pontos na fila"); com a API local
   de pé, upload na janela de 3 min ou evento de chegada (`chegada_geofence`).
   Sem API: log "FALHOU — N ponto(s) seguem na fila" (fila preservada).
6. **Bateria** — simulador não reporta (`--`); em device, <20% → `RESERVA`
   laranja.

## Checklist de interop Kotlin→Swift (conferir no Mac)

Este código foi escrito em host Linux SEM Xcode. As chamadas ao framework
`shared` estão centralizadas em `IosTrackingService.swift` (seções marcadas
`MAPA shared→Swift` e `aplicarEvento`/`ligarGps`) + `TrackingStore.swift`.
Se o autocomplete do Xcode mostrar grafia diferente, o ajuste é pontual:

| Kotlin (`shared`) | Assumido em Swift | Se não compilar, procurar |
|---|---|---|
| `TrackingPolicy()` (arg default) | `TrackingPolicy()` | init com `bateriaReserva:` |
| `policy.onEvent(event, agoraMs)` | `policy.onEvent(event:agoraMs:)` | `onEventEvent(…)` / labels |
| enum `TrackingState.PARADO` etc. | `TrackingState.PARADO` (classe + `==`) | `.parado`/minúsculo — ajustar `mapearEstado` |
| enum `GpsAccuracy.HIGH` | `GpsAccuracy.HIGH` (classe + `==`) | idem, em `nomePrecisao`/`ligarGps` |
| `object`/`data object` eventos | `TrackingEventJornadaIniciada.shared` etc. | `TrackingEventJornadaIniciada()` |
| `data class` eventos | `TrackingEventMovimentoDetectado(movendo:)`, `AoVivoSolicitado(ttlMs:)`, `NivelBateria(nivel:)` | labels do init |
| sealed `TrackingCommand` | casts em `TrackingCommandLigarGps`/`DesligarGps`/`EnviarBatch(.motivo)` | nomes das subclasses |
| `TRACKING_CONFIGS` (mapa) | **não usado**: strings espelho p/ exibição + `estado == AO_VIVO` p/ upload imediato | opcionalmente `TrackingPolicyKt.TRACKING_CONFIGS` |
| `val` (só leitura) | `var` get-only (`policy.estado`, `.emReserva`, `.aoVivoAteMs`) | idem |
| `PontoTelemetria(...)` | init com TODOS os args (defaults não cruzam) | labels `velocidadeKmh:` etc. |
| `suspend uploadTelemetry(...)` | `api.uploadTelemetry(entregadorId:rotaId:pontos:completionHandler:)` | assinatura do completion |
| `ApiClient(baseUrl = …)` | `ApiClient(baseUrl:)` (overload de default arg) | se não existir: factory no shared |

## Limitações conhecidas (espelham o Android esqueleto)

- **Fila em memória** (`TrackingStore`, cap 1000): processo morto = fila
  perdida. Fase 2: SQLDelight (interface `ApiClient.PointStore`).
- **Paradas mock** de Cravinhos (mesmas 5 do Android) para UI e geofence;
  lista real via `ApiClient.rotaHoje` quando houver login/rota.
- **Entregador mock** `entregador-mock-1` no upload.
- **Jornada não sobrevive a kill do processo** (filosofia do Android
  START_NOT_STICKY): relance por geofence pós-kill encontra jornada morta e
  ignora eventos. Persistir/retomar é fase 2.
- Motion activity não existe no simulador (`isActivityAvailable == false`) —
  usar botões debug.
- `background modes: fetch` declarado, sem uso real ainda.
- Ao vivo ainda é local (botão debug); fase 2 via push do dashboard.

## Estrutura

```
ios/
├── project.yml                    # XcodeGen → entregalocalMotoboy.xcodeproj (gerado, não versionado)
├── Podfile                        # pod 'shared' :path => '../shared' (framework estático)
└── entregalocalMotoboy/
    ├── entregalocalApp.swift      # @main App (dark fixo)
    ├── JornadaView.swift          # tela Jornada de hoje (badge/fila/paradas/log)
    ├── IosTrackingService.swift   # ⭐ adapters nativos: CLLocation/CMMotion/bateria/geofence
    ├── TrackingStore.swift        # fila peek+ack em memória (cap 1000)
    ├── Mock.swift                 # 5 paradas mock de Cravinhos (UI + geofence)
    └── Info.plist                 # permissões, background modes, portrait, ATS local
```

## Referências

- `docs/concepcao.md` §5 — rastreio econômico (requisito de nível 0) e LGPD
- `docs/decisao-mobile-kmp.md` — decisão KMP e divisão de camadas
- `../android/` — app de referência (mesma policy, adapters nativos)
