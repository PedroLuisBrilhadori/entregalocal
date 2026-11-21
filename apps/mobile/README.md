# entregalocal · mobile (KMP)

App do motoboy — entregas locais em Cravinhos/SP. Kotlin Multiplatform com
**UI nativa dupla**: lib compartilhada em Kotlin (domain + tracking policy +
API client) e UI nativa por SO (Compose no Android, SwiftUI no iOS).
Decisão completa: [`../../docs/decisao-mobile-kmp.md`](../../docs/decisao-mobile-kmp.md).

## Estrutura

```
apps/mobile/
├── shared/    # KMP (br.com.entregalocal.shared): TrackingPolicy ⭐, DTOs 1:1
│              # com a API NestJS, ApiClient (Ktor). Puro e testável no host.
├── android/   # app Kotlin + Compose (br.com.entregalocal.motoboy) — fase atual
└── ios/       # app Swift/SwiftUI — fase 2 (ver ios/README.md)
```

A raiz Gradle é **este diretório** (`apps/mobile/`): `settings.gradle.kts`
inclui `:shared` e `:android`; o version catalog está em
`gradle/libs.versions.toml`.

## Testes da policy (rápidos, no host)

```bash
cd apps/mobile
./gradlew :shared:jvmTest
```

A `TrackingPolicy` é pura (sem plataforma, sem relógio, sem IO) — os testes
em `shared/src/commonTest/` cobrem a máquina de estados uma única vez para
os dois SOs.

## Abrindo o Android

Android Studio → **Open** → selecionar `apps/mobile/` (a raiz Gradle, não o
repo inteiro). Rodar o configuration `android` (module `:android`,
`MainActivity`). Requer compileSdk 35 (minSdk 26). Build por linha:

```bash
./gradlew :android:assembleDebug
```

> Nota: `sdk.dir` está fixo no `gradle.properties` (dev-workstation). Em outra
> máquina, apontar para o SDK local ou usar `local.properties`.

## Rastreio econômico (requisito de nível 0)

O coração do app é a `TrackingPolicy` (`shared/`): eventos da plataforma →
comandos de GPS/upload, com o objetivo de eliminar GPS ligado + radio + wake
locks (docs/concepcao.md §5).

**Metas de bateria mensuráveis: `<3–4%/h` em rota ativa, `<1%/h` em espera**
(a telemetria coleta `nivelBateria`; o número vira relatório por jornada no
dashboard).

### Estado atual do app Android (esqueleto, 0.1.0)

- Tela "Jornada de hoje" (dark) com a policy REAL rodando: badge de estado,
  fila de pontos, paradas mock de Cravinhos e log dos comandos emitidos.
- **Eventos simulados na UI** (Movimento ✓/✗, Cheguei/Saiu da parada, Ao
  vivo 90s, Bateria 10%) — validam a policy sem hardware.

### Próxima fase

- Foreground service real (`FOREGROUND_SERVICE_LOCATION`) com
  FusedLocationProvider, GeofencingClient (~100 m por parada) e
  ActivityRecognition — as permissões já estão no manifest.
- Fila real de telemetria (SQLDelight) + upload batch 2–5 min.
- Ícones do launcher (omitidos de propósito no esqueleto).
