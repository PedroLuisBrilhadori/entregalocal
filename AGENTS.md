# AGENTS.md — entregalocal

Plataforma de entregas locais (piloto Cravinhos/SP): API + dashboard web +
app do motoboy + roteamento OSRM. Repo próprio dentro do workspace
`projetos/` — commits de código acontecem AQUI, nunca na raiz do workspace.

## Regras de ouro

1. **Bateria do motoboy é requisito de nível 0.** Qualquer mudança no app
   mobile que afete localização/radio/wake lock passa por
   `docs/concepcao.md` § rastreio econômico. Metas: <3–4%/h em rota ativa,
   <1%/h em espera. Se dúvida, medir (a telemetria já carrega nível de
   bateria).
2. **Multi-empresa (tenant) desde o dia 1**: toda entidade de negócio tem
   `empresaId`; toda query de leitura filtra por ele. Nada de "depois eu
   isolo".
3. **Não inventar payload no front** (mesma regra do workspace): DTOs da
   API em `apps/api/src/modules/<mod>/dtos/` são a fonte; web/mobile
   consomem via `apps/*/src/api/`.
4. LGPD: localização é dado sensível. Consentimento explícito do entregador
   (`Entregador.consentimentoLocalizacao`); retenção de trajeto bruto
   curta (ver concepção). Nunca logar coordenadas em texto plano.

## Mapa

| Path | Papel |
|---|---|
| `apps/api/src/database/entities/` | entidades TypeORM — fonte de verdade do domínio |
| `apps/api/src/modules/<mod>/dtos/` | DTOs de entrada/saída (contrato com front) |
| `apps/api/src/modules/roteirizacao/` | cliente OSRM + sequenciamento de paradas |
| `apps/mobile/shared/` | KMP: tracking policy pura + domain + API client Ktor (ver `docs/decisao-mobile-kmp.md`) |
| `apps/mobile/shared/.../TrackingPolicy.kt` | máquina de estados do rastreio econômico (NÃO editar sem reler a concepção §5) |
| `infra/docker-compose.yml` | Postgres/PostGIS (:5436) + OSRM (:5001, profile `routing`) |
| `infra/osrm/` | build do grafo de Cravinhos a partir do OSM |
| `rotas/` | módulo ônibus (PoC): pipeline tracks GPS → traçado/paradas p/ o site transit.example.com + protocolo de coleta; logger próprio no app iOS (aba "Trajeto") |
| `docs/concepcao.md` | documento mestre do produto (domínio, bateria, roadmap) |
| `docs/hardware-rastreador.md` | pesquisa de hardware do rastreador embarcado (ônibus/entrega; fontes Gemini via scraper-tool, decisões abertas) |
| `docs/artefatos/` | mapa da cidade, polígono do município, áudio/transcript da ideia |

## Comandos

```bash
# API (dentro de apps/api)
pnpm dev               # nest start --watch :3000
pnpm migration:generate    # diff entities → migration (requer DB no ar)
pnpm migration:run
pnpm unit              # jest

# Web (apps/web)
pnpm dev               # vite :5173
pnpm build

# Mobile (apps/mobile)
npx expo start         # sem install local ainda? ver README do app

# Infra
docker compose -f infra/docker-compose.yml up -d
bash infra/osrm/build-osrm-data.sh   # gera grafo OSRM de Cravinhos
```

## Convenções

- Node + pnpm; monorepo com `pnpm-workspace.yaml` (apps/api, apps/web,
  apps/mobile). Infra compartilhada na raiz do repo.
- API: NestJS 11, TypeORM (postgres), validação com class-validator.
  Migrations sempre (nunca `synchronize`).
- Web: React + Vite + Tailwind + MapLibre. Estado de servidor:
  @tanstack/react-query.
- Mobile: KMP nativo-duplo (decisão 2026-11-21) — shared Kotlin puro
  (policy testável em commonTest) + Compose no Android; iOS fase 2 com
  SwiftUI consumindo o framework do shared. Sem ponte JS.
- Commits: convenção conventional (`feat:`, `fix:`, `docs:`, `chore:`),
  em pt-BR no corpo quando ajudar.

## Fonte do mapa/dados geográficos

OpenStreetMap (ODbL). A malha de Cravinhos e o polígono do município estão
em `docs/artefatos/` com procedimento de regeneração em
`docs/mapa-cravinhos.md`. Nota: Overpass e mirrors ficam bloqueados na
rede do dev-workstation — usar a API 0.6 direta (`api.openstreetmap.org/api/0.6/map`),
que funciona.
