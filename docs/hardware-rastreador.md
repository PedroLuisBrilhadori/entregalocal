# Hardware — rastreador embarcado

**Fonte**: pesquisa de componentes numa conversa com o Gemini
("Projeto de Rastreador Solar para Ônibus",
[gemini.google.com/app/04b0a227f12e7e54](https://example.com/private-chat-redacted),
2026-11-22), exportada pelo scraper-tool:
`~/.local/share/scraper-tool/exports/gemini/projeto-de-rastreador-solar-para-onibus-04b0a227.md`
(cache JSON normalizado + stash cru da resposta em
`~/.local/share/scraper-tool/cache/gemini/`). Este doc destila o conteúdo
técnicamente relevante para os dois rastreios do repo — nada aqui está
comprado nem decidido.

## Onde encaixa no produto

| Uso | Como ajuda | Referência |
|---|---|---|
| **Ônibus — fase 4 "ao vivo"** (`rotas/`) | Rastreador fixo no veículo dispensa o celular do motorista: posição contínua sem depender de alguém abrir o app | `rotas/README.md` (fases), `rotas/docs/protocolo-coleta.md` |
| **Entrega — telemetria** | Complemento opcional ao rastreio econômico do celular do motoboy (um dispositivo dedicado não toca no requisito de bateria — mas é hardware extra por veículo) | `docs/concepcao.md` §5 |

⚠️ **LGPD segue valendo**: localização de veículo/rastreador também é dado
sensível — consentimento/registro do dispositivo entram no mesmo regime da
seção LGPD da concepção. Nunca logar coordenadas em texto plano.

## Arquitetura (3 blocos)

```
[ GPS NEO-6M ]──┐
                ├─▶ [ ESP32 ]───▶ [ SIM800L / A7670SA ]───▶ MQTT/HTTP/SMS ─▶ servidor
[ MicroSD    ]──┘      ▲  ▲
                       │  └── conversor step-down ◀── rede do veículo (24V/12V)
                       └───── TP4056 ◀── painel solar 6V ◀▶ bateria 18650
```

1. **Processamento/conectividade** — ESP32 + módulo celular;
2. **Energia** — solar + bateria (autonomia noturna/estacionado) e/ou rede veicular;
3. **Entrada veicular** — rebaixamento de tensão com margem p/ picos do alternador.

## Componentes (pesquisa Gemini)

### Cérebro, GPS e conectividade

| Componente | Papel | Observações |
|---|---|---|
| ESP32 (dev board 38 pinos) | Lê GPS, monta o pacote, controla modem | **deep sleep** é a chave p/ autonomia |
| GPS NEO-6M (GY-NEO6MV2) c/ antena | Coordenadas (~2,5 m) | antena externa ajuda dentro da lataria; salva config na EEPROM; gratuito (só recebe satélite) |
| SIM800L quad-band | Transmissão via **2G/GPRS** | versão **V2.0 5V** tem pinos TTL compatíveis direto com ESP32 (sem divisor); picos de até **2A** |
| **A7670SA** (alternativa) | **4G LTE Cat-1** + fallback 2G + **GPS integrado** | mais caro, mas mata o NEO-6M e blinda contra desligamento do 2G |

### Energia (autonomia noturna / estacionado)

| Componente | Papel | Observações |
|---|---|---|
| Mini painel solar 6V / 1,2 W (210 mA) | Recarga diurna | tensão ideal p/ carregar lítio |
| TP4056 c/ proteção dupla | Carga da 18650 + proteção de descarga | entrada por USB-C/micro-USB 5V |
| Célula 18650 3,7V (2600–3200 mAh) | Autonomia noturna | seguras p/ modem: **LG INR18650MH1** (10A) e **Nitecore 3400 mAh** (proteção interna); uma célula boa segura a noite inteira com deep sleep |

### Entrada veicular (ônibus 24V / carro-moto 12V)

| Componente | Papel | Observações |
|---|---|---|
| Conversor step-down 6–24V→5V 3A (USB) | Rede do veículo p/ carga | base |
| Conversor step-down 9–36V→5V 5A | Alternativa robusta | aguenta picos até 36V (alternador carregando) |
| 2× diodo Schottky **1N5819** | Isolar painel solar × conversor | um em cada entrada do TP4056 — evita corrente de retorno entre fontes |

### Armazenamento offline

| Componente | Papel |
|---|---|
| Módulo MicroSD (TF) | Grava semanas de coordenadas; upload quando achar Wi-Fi conhecido (ex.: garagem) — custo zero de chip |

## Conectividade — como o dado chega

- **MQTT (recomendado)**: ESP32 publica coordenadas num broker self-hosted
  (Mosquitto no servidor — casa com a infra do repo). Consumo mínimo de
  dados, reconexão rápida em túneis/áreas de sombra, entrega em tempo real
  para painel web.
- **HTTP POST/GET**: chamada direta a um endpoint da API. ⚠️ O SIM800L sofre
  com TLS/HTTPS moderno — preferir HTTP comum (rede fechada da malha/mesh)
  ou gateway na frente.
- **SMS de emergência**: fallback em rodovia sem dados — link do Google Maps
  direto pro celular.
- **"Rede própria" (LoRa) — descartada**: exigiria antenas/gateways próprios
  espalhados pelas rotas.

**Receita dos dados**: ESP32 lê lat/lon do GPS → pacote mínimo (JSON) →
comandos AT pela serial → SIM800L abre GPRS com a APN da operadora →
broker/endpoint. Com ~20 MB/mês sobra p/ envio a cada 15 s.

## Chips (SIM) e cobertura 2G

- **M2M multi-operadora** (rastreador): conecta na melhor rede
  (Vivo/Claro/TIM) — evita ficar sem sinal mudando de bairro/cidade.
  Ex.: **M2M Multi-op 20 MB** (rastreador) e **Chip M2M 50 MB IoT Algar**
  (telemetria, 50 MB/mês).
- **2G em SP (2026-11)**: TIM e Claro mantêm 2G ativo na maior parte;
  **Vivo já desligou 2G em várias localidades**. Anatel suspendeu
  certificação de novos aparelhos 2G/3G, mas a rede segue operando sem data
  nacional de desligamento. **Testar o sinal 2G na rota real
  (Cravinhos↔RPP) antes de fechar compra** — ou ir direto de A7670SA.

## Cuidados de montagem

1. **SIM800L**: picos de 2A na transmissão — ligar **direto na bateria**
   (célula aguenta: MH1 = 10A) com **capacitor 1000 µF** em paralelo; nunca
   puxar dos pinos do ESP32.
2. **Calor**: lítio degrada/acima de 60 °C é risco — caixa ventilada, longe
   do para-brisa e do cofre do motor.
3. **Antenas**: lataria do veículo mata sinal — antenas externas (GPS e GSM,
   conector SMA) fixadas no vidro/forro com cabo longo.

## Decisões abertas

- [ ] Perfil do protótipo: **2G SIM800L** (tempo real, barato) vs **offline
  MicroSD + Wi-Fi da garagem** (custo zero de chip) vs **A7670SA 4G**
  (à prova de futuro).
- [ ] Operadora/chip M2M e cobertura real na rota (teste de campo).
- [ ] Formato de ingestão: o rastreador alimenta o **protocolo de coleta**
  do `rotas/` (batch/GPX compatível com `scripts/ingestar_track.py`) ou um
  endpoint MQTT próprio? (fase 4 define)
- [ ] No lado entrega: só voltar aqui se o rastreio econômico do celular
  (`TrackingPolicy`) não bater as metas de bateria — o hardware é plano B,
  não substitui o app (LGPD/consent continuam no entregador).
