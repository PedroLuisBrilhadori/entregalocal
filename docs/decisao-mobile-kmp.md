# Decisão: mobile nativo com KMP (2026-11-21)

> Origem: relatório de sessão de pesquisa trazido pelo mantenedor
> ("Estratégia mobile nativa para o entregalocal"). Decisão aceita e
> aplicada no dia 2026-11-21 — substitui o esqueleto Expo inicial.

## Decisão

**Kotlin Multiplatform (KMP) com UI nativa dupla**: app 100% nativo por SO
(Kotlin/Compose no Android, Swift/SwiftUI no iOS) com lib compartilhada em
Kotlin compilando para as duas plataformas (Kotlin/Native no iOS). Sem
engine de UI intermediária (Flutter) nem ponte JS (React Native) — o
requisito crítico do produto (**rastreio que não drena bateria**) depende de
APIs de plataforma de baixo nível, e KMP deixa essas camadas 100% nativas.

## Layout da lib compartilhada (`apps/mobile/shared/`)

Princípio: **toda decisão de negócio em Kotlin puro compartilhado; toda
execução de hardware nativa por plataforma, conectada por expect/actual.**
Regras testáveis uma única vez, rodando idênticas nos dois SOs.

| Camada | Onde | Conteúdo |
|---|---|---|
| Domain | shared (puro) | models (Pedido, Rota, Parada, EventoEntrega), máquina de estados da entrega |
| **Tracking policy** ⭐ | shared (puro) | amostragem adaptativa: eventos (movimento, geofence, bateria 15%, pedido de ao vivo) → comandos (GPS on/off, taxa 20s/5s/60s, upload). É o coração da eficiência de bateria — puro, testado em `commonTest` |
| Telemetry store | shared | fila local (SQLDelight na produção; interface `ApiClient.PointStore`) + upload batch com retry/backoff |
| API client | shared | Ktor + DTOs 1:1 com a API NestJS (contrato único — regra cross-app) |
| Location/Geofence/Activity | nativo | Android: FusedLocationProvider, GeofencingClient, ActivityRecognition, Foreground Service · iOS: CoreLocation (CLRegion), CMMotionActivity, background modes |
| UI | nativo | Android: Compose · iOS: SwiftUI (telas do motoboy são simples) |

## Alternativa rejeitada

**Compose Multiplatform** (uma UI só para os dois SOs): menos código, mas a
UI iOS deixa de ser SwiftUI de verdade e a interop com location em
background fica mais grossa. Reavaliar apenas se o app do cliente final um
dia virar nativo (aí UI compartilhada compensa).

## Estrutura e ordem

```
apps/mobile/
├── shared/     # KMP: domain + tracking-policy + telemetry + api-client
├── android/    # app Kotlin + Compose (começa AQUI)
└── ios/        # app Swift + SwiftUI (fase 2; consome shared via framework)
```

Ordem de execução: (1) DTOs da API primeiro (3 frentes andam soltas);
(2) shared KMP com tracking policy + testes; (3) Android; (4) web em
paralelo; (5) iOS reaproveitando tudo.

**Por que Android primeiro**: motoboy do interior ≈ 100% Android. Com KMP
estruturado desde o dia 1, o iOS futuramente só ganha UI + adapters
`actual`, zero reescrita de lógica.

## Pendências (2026-11-21)

- [ ] Foreground service real no Android (esqueleto atual valida a policy
      com eventos simulados) + geofence + activity recognition nativos
- [ ] Toolchain iOS (macOS) — fase 2
- [ ] SQLDelight como PointStore de produção
