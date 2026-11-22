# Concepção — entregalocal

> Origem: áudio de 88s de 2026-11-21 (`artefatos/ideia-original.ogg`,
> transcript em `artefatos/transcript-ideia-2026-11-21.json`) + conversa.
> Este é o documento mestre. Decisões novas entram aqui com data.

## 1. Problema e produto

Pequenos comércios de **Cravinhos/SP** que têm motoboy próprio não têm
ferramenta de roteirização nem rastreio — entregam no improviso, gastando
combustível e tempo, e o cliente final fica sem previsão. Concorrentes
(Rappi/iFood) agregam lojas mas não atendem "a loja com o próprio motoboy".

**Produto**: SaaS multi-empresa onde o comércio cadastra pedidos, monta a
rota do motoboy otimizada, acompanha a entrega ao vivo e o cliente final
segue tudo por link, sem instalar nada. A cidade pequena é vantagem: grafo
viário inteiro (377 km, ~1116 vias) cabe em memória; roteamento
self-hosted é barato; e a telemetria acumulada vira vantagem competitiva
local (tempos reais por aresta/horário que nenhum player nacional tem).

## 2. Atores

| Ator | Superfície | O que faz |
|---|---|---|
| Comerciante (dono/gerente) | dashboard web | cadastra pedidos, monta/acompanha rotas, relatórios |
| Motoboy | app Android (iOS depois) | jornada do dia, rota em ordem, check-in por parada, comprovante |
| Cliente final | **link web, sem app** | "onde está meu pedido" |
| Plataforma (nós) | admin interno | onboarding de empresas, faturamento (depois) |

## 3. Domínio (entidades)

| Entidade | Campos essenciais | Notas |
|---|---|---|
| `Empresa` (tenant) | nome, slug, cnpj, endereço/lat-lon, ativo | cadastro self-service, trial |
| `Entregador` | empresaId, nome, telefone, veículo, status, **consentimentoLocalizacao** | status: offline/disponível/em_rota |
| `ClienteFinal` | nome, telefone, endereço (lat-lon + apelido) | cache de geocoding local cresce com o uso |
| `Pedido` | empresaId, cliente, endereço, valor a cobrar, janela, status | status: criado→atribuído→coletado→a_caminho→entregue/falhou |
| `Rota` | empresaId, entregadorId, data, status | a "mochila" do dia |
| `RotaParada` | rotaId, pedidoId, ordem, ETA | sequência otimizada |
| `EventoEntrega` | pedidoId, tipo, em, lat-lon, payload | trilha de auditoria + comprovante |
| `TelemetriaPonto` | entregadorId, rotaId?, lat-lon, velocidade, **nivelBateria**, precisão, capturadoEm | chega em **batch** |
| `TempoAresta` | aresta, faixaHorária, tempoMedioS, amostras | o "aprende com o uso" — recalibra pesos do roteador |

Regra multi-tenant: **toda** entidade de negócio carrega `empresaId`; toda
consulta filtra por ela. Exceção: `TempoAresta` é global (benefício de rede
entre empresas).

## 4. Roteirização

1. **Grafo**: extract OSM do município (polígono em `artefatos/poly.json`)
   → OSRM self-hosted (docker, `infra/osrm/`), profile carro.
2. **Matriz de tempos**: OSRM `/table` entre paradas → sequenciamento com
   nearest-neighbor + 2-opt (suficiente p/ 5–15 paradas). OR-Tools só se
   crescer (multi-motoboy no mesmo lote).
3. **Aprendizado com o uso**: telemetria → tempo real por aresta × faixa
   horária → fator multiplicativo sobre o tempo do OSRM (começa global por
   faixa: pico escolar 11h30–13h, chuva etc.; refina por aresta quando houver
   amostra suficiente). ETAs e rotas melhoram sozinhos — é o moat local.

## 5. Rastreio econômico (requisito de nível 0)

**Princípio**: bateria gasta com GPS ligado + radio + wake locks. A meta é
eliminar os três. A regra do produto: nenhum recurso entra no app do
motoboy sem passar por esta seção.

### Máquina de estados do tracking (implementada em `apps/mobile/src/lib/tracking.ts`)

| Estado | Gatilho | GPS | Taxa | Upload |
|---|---|---|---|---|
| `parado` | parada em andamento / esperando | **off** | 0 (geofence cuida) | só eventos |
| `em_movimento` | activity recognition: veículo | on | 1 ponto / 15–30 s | batch 2–5 min |
| `ao_vivo` | alguém assistindo (dashboard/cliente) | on | 1 ponto / 5 s | imediato, **TTL curto** (ex.: 90 s sem renovação → volta ao batch) |
| `reserva` | bateria < 20% | on | 1 ponto / 60 s | batch |

Regras complementares:

1. **Activity recognition primeiro** (acelerômetro é ~grátis): só liga GPS
   quando detecta veículo em movimento.
2. **Fused Location Provider** (Android) / significant location changes
   (iOS). Nunca GPS cru.
3. **Geofence nas paradas** (raio ~100 m): o SO acorda o app na chegada,
   zero polling.
4. **Batch upload**: pontos em fila local (SQLite), sobem a cada 2–5 min ou
   em evento de ciclo de vida (chegou/entregue). Nunca request por ponto.
5. **Ao vivo sob demanda**: dashboard/link do cliente pede modo ao vivo;
   taxa alta só enquanto há espectador (renovação por heartbeat; expira).
6. **Foreground service só na jornada** (transparência + confiabilidade
   Android), morto no fim do expediente. Mapa só renderiza em foreground.
7. App leve: bundle pequeno, zero SDK de analytics pesado, offline-first.

**Meta mensurável**: <3–4%/h em rota ativa; <1%/h em espera. A telemetria
já coleta `nivelBateria` — o número vira argumento de venda (relatório de
bateria por jornada no dashboard).

### LGPD

Localização = dado sensível. Consentimento explícito do entregador com
timestamp; trajeto bruto retido 30–90 dias; agregados (`TempoAresta`)
permanecem; exclusão a pedido. Nunca logar coordenadas em texto plano.

## 6. Superfícies e stack

| Superfície | Stack | Ordem |
|---|---|---|
| API | NestJS 11 + TypeORM + Postgres/PostGIS (docker :5436) | agora |
| Dashboard | React + Vite + Tailwind + MapLibre (tiles OpenFreeMap) | agora |
| App motoboy | **KMP nativo-duplo** (ver `decisao-mobile-kmp.md`): shared Kotlin (tracking policy pura + Ktor) + Compose no Android; SwiftUI no iOS na fase 3 | agora (Android) |
| Link cliente final | página web pública (sem login p/ acompanhamento) | fase 2 |
| Roteamento | OSRM docker (:5001) + grafo de Cravinhos | agora (infra) |
| Admin/faturamento | depois do MVP | fase 3 |

## 7. Roadmap

**MVP (validar com 2–3 comércios de Cravinhos)**
1. Cadastro de empresa + pedidos (manual) — API + dashboard ✅ (2026-11-21)
2. App motoboy: jornada, rota em ordem, check-in por parada, tracking batch ✅ policy pronta (12 testes); coleta real nativa em andamento (foreground service + FusedLocation)
3. Roteirização OSRM ✅ (2026-11-21) — grafo real da cidade (:5001, CH), `/planejar` NN+2-opt, `/planejar-lote` sweep multi-entregador e `estrategia: 'otima'` (Held-Karp ≤15 paradas); GET rotas da empresa
4. Integrações ✅ (2026-11-21) — API key por empresa (sha256), `POST /integracoes/v1/pedidos` com geocoding automático (Nominatim+cache 30d)
5. Link de acompanhamento do cliente final — em andamento (2026-11-21)
6. Relatório mínimo: entregas/dia, km, tempo médio, bateria gasta

**Fase 2**: aprendizado por faixa horária (`TempoAresta` já no schema);
comprovante com foto; notificações push pro comerciante; modo ao vivo via
push (hoje o TTL é local ao app).

**Fase 3**: faturamento por entrega/assinatura, expansão Serrana/Sertãozinho
(grafo regional), iOS, OR-Tools se restrições duras (janelas/capacidade).

## 7-bis. Modos do produto e captura por foto (2026-11-21, mantenedor)

**Um produto, duas lentes** — mesmas APIs (pedidos, rotas, planejamento,
telemetria, link de acompanhamento), **layouts distintos por modo**:

| | Modo `loja` | Modo `motorista` |
|---|---|---|
| Quem | comerciante com motoboys próprios | quem entrega p/ marketplaces (iFood/Rappi/Loggi) |
| Entrada de pedidos | manual, integração API, foto | **FOTO do lote → OCR → endereços** |
| Rota | planeja para os motoboys da loja | planeja pra SI (entregador próprio, 1 clique) |
| Web | dashboard completo | "Meu dia": capturar lote, minha rota |
| Preço | mensal | **diário e semanal** (+ teste grátis) — renda variável |

Implementado: `Empresa.modo` + `planoTipo/planoValidoAte` (diário = até
23:59; semanal = +7d) · módulo `captura` (foto base64 → tesseract pt-BR
local [tessdata_fast no repo, sem custo/foto] → parser puro `extrairEntregas`
[6 testes] → geocode com retry de variantes → rascunhos editáveis →
confirmar cria pedidos + rota em 1 clique). LGPD: a foto NÃO persiste (tmp
sempre removido). App mobile: câmera + ML Kit on-device é o próximo passo
(a API `/captura` aceita o mesmo pipeline a partir do texto).

## 8. Decisões registradas

- 2026-11-21 — nome `entregalocal` (não amarra a cidade; expansível).
- 2026-11-21 — Android primeiro (público motoboy interior); iOS na fase 3.
- 2026-11-21 — OSRM self-hosted com extract próprio; tiles OpenFreeMap
  (sem key) no MapLibre.
- 2026-11-21 — postura de bateria: metas de %/h são critério de aceite de
  qualquer PR do app mobile.
- 2026-11-21 — **mobile = KMP nativo-dupla UI** (Compose/SwiftUI), sem ponte
  JS nem engine de UI — o requisito bateria exige plataforma de baixo nível
  (`decisao-mobile-kmp.md`). Substituiu o esqueleto Expo do primeiro dia.
- 2026-11-21 — roteirização com DUAS estratégias selecionáveis por requisição
  (`estrategia: heuristica|otima`): NN+2-opt e Held-Karp exato (≤15 paradas).
  Decisão do mantenedor: desenvolver ambos e comparar com o mapa real.
- 2026-11-21 — OSRM alimenta-se do XML da cidade versionado no repo
  (`docs/artefatos/osm-cidade.xml`); Geofabrik sem extract de SP e ghcr.io
  bloqueado na rede do dev-workstation (ver `infra/osrm/build-osrm-data.sh`).
- 2026-11-21 — **toda rota termina com retorno à matriz** (mantenedor). O
  sequenciamento opera em CICLO (2-opt e Held-Karp); `duracaoMin` inclui a
  perna final; `Rota.retornoMin` guarda a perna para o dashboard.
- 2026-11-21 — **despacho dinâmico (decisão de recarga)**: quando um pedido
  fica pronto na matriz, `POST /despacho/avaliar-recarga` compara por
  entregador o cenário A (pedido espera o retorno natural) vs B (desvio à
  matriz antes de terminar a mochila), com OSRM real, telemetria como
  posição e atraso às ETAs prometidas no score (`modules/despacho/`).
- 2026-11-21 — **modos loja|motorista**: mesmo produto, layouts distintos,
APIs compartilhadas; motorista de marketplace captura o lote por FOTO
(OCR local tesseract) e roteiriza pra si; plano diário/semanal (ver §7-bis).
- 2026-11-21 — **Routing-as-a-Service**: o mapa + roteador + TSP viram
  produto de API (`/api/v1/rota|matriz|otimizar|geocode`, X-API-Key, rate
  limit 60/min, uso contabilizado por chamada) — ver `docs/api-rotas.md`.
  Segunda linha de receita além do SaaS.
