// Deck de captação — entregalocal · Cravinhos/SP
// Uso: NODE_PATH=$(npm root -g) node docs/poc/deck/build_deck.js
// Paleta: BG dark #101418 (igual ao mapa de prospecção) · PRIMARY teal #0D9488 (marca) · ACCENT laranja #E8590C (motoboy)
const pptxgen = require("pptxgenjs");

const BG_DARK = "101418";
const BG = "FFFFFF";
const PRIMARY = "0D9488";
const PRIMARY_DARK = "0B7A70";
const ACCENT = "E8590C";
const TEXT = "1E293B";
const MUTED = "64748B";
const TINT = "F0FDFA"; // teal-50 p/ cards
const SCREENS = "docs/poc/screens";

const W = 13.33, H = 7.5, M = 0.6;
const F = "Arial";

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.author = "entregalocal";
pres.title = "entregalocal — o delivery do seu comércio, com rota de verdade";

const shadow = () => ({ type: "outer", color: "000000", blur: 8, offset: 2, angle: 45, opacity: 0.18 });

/** pino de mapa — motivo visual do deck */
function pino(slide, x, y, size, cor) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: size, h: size, fill: { color: cor } });
  slide.addShape(pres.shapes.OVAL, {
    x: x + size * 0.32, y: y + size * 0.32, w: size * 0.36, h: size * 0.36,
    fill: { color: "FFFFFF" },
  });
}

function rodape(slide, texto) {
  slide.addText(texto, { x: M, y: H - 0.55, w: W - 2 * M, h: 0.35, fontSize: 11, fontFace: F, color: MUTED, margin: 0 });
}

// ---------------------------------------------------------------- 1 · CAPA
{
  const s = pres.addSlide();
  s.background = { color: BG_DARK };
  pino(s, W - 3.2, 1.0, 2.2, ACCENT);
  pino(s, W - 4.6, 2.6, 1.2, PRIMARY);
  pino(s, W - 2.2, 3.4, 0.9, "3A4149");
  s.addText("entregalocal", { x: M, y: 2.0, w: 9, h: 1.1, fontSize: 66, bold: true, fontFace: F, color: "FFFFFF", margin: 0 });
  s.addText("O delivery do seu comércio, com rota de verdade.", {
    x: M, y: 3.2, w: 8.6, h: 0.9, fontSize: 28, fontFace: F, color: PRIMARY, bold: true, margin: 0,
  });
  s.addText("Pedidos, rota otimizada e acompanhamento do cliente — feito para Cravinhos · SP", {
    x: M, y: 4.15, w: 8.4, h: 0.6, fontSize: 16, fontFace: F, color: "94A3B8", margin: 0,
  });
  s.addText("Proposta de piloto · 2026", { x: M, y: 6.5, w: 6, h: 0.4, fontSize: 12, fontFace: F, color: "64748B", margin: 0 });
}

// ---------------------------------------------------------- 2 · O PROBLEMA
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("Entregar no improviso custa caro.", {
    x: M, y: 0.55, w: W - 2 * M, h: 0.9, fontSize: 40, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  const dores = [
    ["Cliente no telefone", "“cadê meu pedido?” — cada ligação é tempo de balcão perdido e cliente ansioso."],
    ["Rota de cabeça", "A ordem das entregas sai do improviso: mais quilometragem, mais combustível, hora do rush engolida."],
    ["WhatsApp vira central", "Pedido chega no áudio, anota no papel, repassa pro motoboy — sem histórico, sem previsão."],
  ];
  dores.forEach(([t, d], i) => {
    const y = 1.8 + i * 1.55;
    pino(s, M, y + 0.12, 0.55, ACCENT);
    s.addText(t, { x: M + 0.85, y, w: 10.5, h: 0.5, fontSize: 22, bold: true, fontFace: F, color: TEXT, margin: 0 });
    s.addText(d, { x: M + 0.85, y: y + 0.5, w: 11.2, h: 0.7, fontSize: 15, fontFace: F, color: MUTED, margin: 0 });
  });
  s.addText("Quem tem app de marca (as grandes) resolve isso com tecnologia. O comércio local, não — até hoje.", {
    x: M, y: 6.45, w: W - 2 * M, h: 0.5, fontSize: 15, italic: true, fontFace: F, color: PRIMARY_DARK, margin: 0,
  });
}

// ------------------------------------------------------------ 3 · A CIDADE
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("A cidade inteira no roteador.", {
    x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  // mapa à direita (quadrado 13x13 → altura 5.9)
  const mapaH = 5.9, mapaW = 5.9;
  s.addImage({ path: "docs/poc/mapa-cidade.png", x: W - M - mapaW, y: 1.35, w: mapaW, h: mapaH, shadow: shadow() });
  const stats = [
    ["33.281", "habitantes (Censo 2022)"],
    ["377 km", "de ruas mapeadas — roteamos essa malha, rua por rua"],
    ["80 ms", "para achar a ordem ótima das entregas — a cidade inteira roteada, rua por rua"],
  ];
  stats.forEach(([n, l], i) => {
    const y = 1.5 + i * 1.75;
    s.addText(n, { x: M, y, w: 5.6, h: 0.95, fontSize: 60, bold: true, fontFace: F, color: i === 0 ? ACCENT : PRIMARY, margin: 0 });
    s.addText(l, { x: M, y: y + 0.95, w: 5.6, h: 0.5, fontSize: 15, fontFace: F, color: MUTED, margin: 0 });
  });
  rodape(s, "Fontes: IBGE Censo 2022 · OpenStreetMap (ODbL)");
}

// ---------------------------------------------------------- 4 · A SOLUÇÃO
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("Três telas, um delivery redondo.", {
    x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  const cards = [
    ["Você no computador", "Pedidos entram, você clica “planejar rota” e a ordem ótima sai pronta com previsão por entrega.", PRIMARY],
    ["Seu motoboy no celular", "App leve com a rota do dia em ordem, chega em cada parada e o cliente vê ele chegar.", ACCENT],
    ["Seu cliente no link", "Sem instalar nada: você manda o link no WhatsApp e ele acompanha o pedido no mapa.", PRIMARY_DARK],
  ];
  const cw = 3.85, gap = 0.35;
  cards.forEach(([t, d, cor], i) => {
    const x = M + i * (cw + gap);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x, y: 1.7, w: cw, h: 3.6, rectRadius: 0.09, fill: { color: TINT }, shadow: shadow(),
    });
    pino(s, x + 0.35, 2.1, 0.7, cor);
    s.addText(t, { x: x + 0.35, y: 3.05, w: cw - 0.7, h: 0.6, fontSize: 20, bold: true, fontFace: F, color: TEXT, margin: 0 });
    s.addText(d, { x: x + 0.35, y: 3.7, w: cw - 0.7, h: 1.4, fontSize: 14, fontFace: F, color: MUTED, margin: 0 });
    s.addText(`${i + 1}`, { x: x + cw - 0.75, y: 1.85, w: 0.5, h: 0.5, fontSize: 22, bold: true, fontFace: F, color: cor, align: "right", margin: 0 });
  });
  // fluxo
  const passos = ["Pedido entra (app, PDV)", "Rota otimizada em 1 clique", "Motoboy entrega", "Cliente acompanha"];
  passos.forEach((p, i) => {
    const x = M + i * 3.1;
    s.addText(p, { x, y: 5.75, w: 2.7, h: 0.75, fontSize: 13, fontFace: F, color: TEXT, margin: 0, bold: i === 1 });
    if (i < 3) s.addText("→", { x: x + 2.7, y: 5.75, w: 0.4, h: 0.75, fontSize: 18, fontFace: F, color: MUTED, margin: 0, align: "center" });
  });
}

// ------------------------------------------------------- 5 · DASHBOARD DEMO
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("Pedidos e rotas no computador da loja.", {
    x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  // screenshot 1440x900 (1.6) — 7.3 x 4.56
  s.addImage({ path: `${SCREENS}/01-dashboard.png`, x: W - M - 7.3, y: 1.5, w: 7.3, h: 4.56, shadow: shadow() });
  const itens = [
    ["Pedido em 20 segundos", "nome, telefone, endereço com busca no mapa"],
    ["Rota com um clique", "ordem otimizada + previsão por entrega"],
    ["Ferramenta sua", "sem taxa por pedido de app de terceiros"],
  ];
  itens.forEach(([t, d], i) => {
    const y = 1.7 + i * 1.35;
    pino(s, M, y + 0.06, 0.45, PRIMARY);
    s.addText(t, { x: M + 0.7, y, w: 4.3, h: 0.5, fontSize: 17, bold: true, fontFace: F, color: TEXT, margin: 0 });
    s.addText(d, { x: M + 0.7, y: y + 0.45, w: 4.3, h: 0.6, fontSize: 13, fontFace: F, color: MUTED, margin: 0 });
  });
  rodape(s, "Screenshots reais do produto rodando com os dados da cidade — não é protótipo de agência");
}

// ------------------------------------------------------------ 6 · A ROTA
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("A ordem ótima das entregas, nas ruas de verdade.", {
    x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  s.addImage({ path: `${SCREENS}/03-rotas.png`, x: W - M - 7.3, y: 1.5, w: 7.3, h: 4.56, shadow: shadow() });
  const itens = [
    ["Mapa da própria cidade", "malha completa de Cravinhos — mão de direção, preferencial, tudo real"],
    ["9 entregas na ordem ótima", "em 80 milissegundos, com retorno à loja incluído"],
    ["Mais entregas por tanque", "menos km rodado = combustível no bolso, todo dia"],
  ];
  itens.forEach(([t, d], i) => {
    const y = 1.7 + i * 1.35;
    pino(s, M, y + 0.06, 0.45, ACCENT);
    s.addText(t, { x: M + 0.7, y, w: 4.3, h: 0.5, fontSize: 17, bold: true, fontFace: F, color: TEXT, margin: 0 });
    s.addText(d, { x: M + 0.7, y: y + 0.45, w: 4.3, h: 0.6, fontSize: 13, fontFace: F, color: MUTED, margin: 0 });
  });
  rodape(s, "Roteamento OSRM com a malha viária de Cravinhos + otimização exata (Held-Karp) — números medidos no produto");
}

// ---------------------------------------------------------- 7 · O CLIENTE
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("Seu cliente acompanha. Sem instalar nada.", {
    x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  // screenshot 390x844 (0.462) — h 5.3 → w 2.45
  s.addImage({ path: `${SCREENS}/05-acompanhar-mobile.png`, x: W - M - 2.9, y: 1.45, w: 2.45, h: 5.3, shadow: shadow() });
  const itens = [
    ["Link no WhatsApp", "quando o pedido sai, você manda o link — pronto"],
    ["Mapa ao vivo", "o cliente vê o motoboy chegando, com previsão em minutos"],
    ["Menos ligação no balcão", "quem pergunta menos, pede de novo mais rápido"],
  ];
  itens.forEach(([t, d], i) => {
    const y = 1.8 + i * 1.4;
    pino(s, M, y + 0.06, 0.45, PRIMARY);
    s.addText(t, { x: M + 0.7, y, w: 4.6, h: 0.5, fontSize: 18, bold: true, fontFace: F, color: TEXT, margin: 0 });
    s.addText(d, { x: M + 0.7, y: y + 0.45, w: 4.6, h: 0.6, fontSize: 13, fontFace: F, color: MUTED, margin: 0 });
  });
  s.addText("“A caminho” — chegando em ~1 min", { x: 5.9, y: 6.7, w: 4.4, h: 0.4, fontSize: 12, italic: true, fontFace: F, color: MUTED, margin: 0, align: "center" });
}

// ---------------------------------------------------------- 8 · BATERIA
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("O celular do motoboy chega vivo no fim do dia.", {
    x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  s.addText("< 4%", { x: M, y: 1.7, w: 3.6, h: 1.3, fontSize: 76, bold: true, fontFace: F, color: ACCENT, margin: 0 });
  s.addText("de bateria por hora em rota — e ZERO parado: o GPS desliga sozinho na parada e reacende no movimento.", {
    x: M, y: 3.0, w: 5.4, h: 1.3, fontSize: 16, fontFace: F, color: MUTED, margin: 0,
  });
  s.addText("App de 12 MB · Android e iPhone · funciona offline e sobe tudo quando tem sinal.", {
    x: M, y: 4.5, w: 5.4, h: 0.8, fontSize: 14, fontFace: F, color: TEXT, margin: 0,
  });
  // estados à direita
  const estados = [
    ["PARADO", "GPS desligado — cerca eletrônica avisa a chegada", "64748B"],
    ["EM ROTA", "1 ponto a cada 20 s — segue o caminho sem pesar", PRIMARY],
    ["AO VIVO", "cliente olhando? 1 ponto/5 s por alguns segundos", ACCENT],
    ["RESERVA", "bateria baixa? cai pra 1/min sozinho", PRIMARY_DARK],
  ];
  estados.forEach(([t, d, cor], i) => {
    const y = 1.6 + i * 1.25;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: 6.6, y, w: 6.1, h: 1.05, rectRadius: 0.08, fill: { color: TINT },
    });
    s.addText(t, { x: 6.95, y: y + 0.18, w: 1.75, h: 0.7, fontSize: 15, bold: true, fontFace: F, color: cor, margin: 0, valign: "top" });
    s.addText(d, { x: 8.75, y: y + 0.18, w: 3.75, h: 0.7, fontSize: 12.5, fontFace: F, color: TEXT, margin: 0, valign: "top" });
  });
  rodape(s, "Máquina de estados validada por testes automatizados — as regras de bateria são requisito do produto");
}

// ------------------------------------------------------- 9 · INTEGRAÇÕES
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("Entra no seu jeito de trabalhar.", {
    x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  const linhas = [
    ["Já tem sistema/PDV?", "Conecta numa API simples: o pedido cai pronto, com endereço no mapa (chave de API dedicada)."],
    ["Trabalha no WhatsApp?", "Cadastra o pedido em 20 segundos — e o link de acompanhamento já sai pra mandar pro cliente."],
    ["Mais de um motoboy?", "Divide o lote entre eles na hora, setores equilibrados da cidade, rota fechada pra cada um."],
  ];
  linhas.forEach(([t, d], i) => {
    const y = 1.75 + i * 1.55;
    pino(s, M, y + 0.1, 0.55, i === 1 ? ACCENT : PRIMARY);
    s.addText(t, { x: M + 0.85, y, w: 10.8, h: 0.5, fontSize: 21, bold: true, fontFace: F, color: TEXT, margin: 0 });
    s.addText(d, { x: M + 0.85, y: y + 0.5, w: 11.3, h: 0.7, fontSize: 15, fontFace: F, color: MUTED, margin: 0 });
  });
  s.addText("Novo pedido pronto enquanto o motoboy está na rua? O sistema calcula se compensa ele voltar agora ou pegar no retorno.", {
    x: M, y: 6.35, w: W - 2 * M, h: 0.55, fontSize: 14, italic: true, fontFace: F, color: PRIMARY_DARK, margin: 0,
  });
}

// ------------------------------------------------------------ 10 · PILOTO
{
  const s = pres.addSlide();
  s.background = { color: BG };
  s.addText("Piloto fundador: 30 dias, sem custo.", {
    x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, fontFace: F, color: TEXT, margin: 0,
  });
  const passos = [
    ["1", "Demo ao vivo", "20 min na sua loja, com seus pedidos de verdade no mapa de Cravinhos."],
    ["2", "30 dias de piloto", "seu motoboy com o app, seus clientes com o link — sem custo, sem fidelidade."],
    ["3", "Você decide", "gostou? R$ 97/mês no plano fundador (as 10 primeiras lojas). Não gostou? Fica o agradecimento."],
  ];
  passos.forEach(([n, t, d], i) => {
    const x = M + i * 4.1;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.7, w: 3.75, h: 3.4, rectRadius: 0.09, fill: { color: TINT }, shadow: shadow() });
    s.addText(n, { x: x + 0.3, y: 1.95, w: 1.2, h: 1.0, fontSize: 54, bold: true, fontFace: F, color: ACCENT, margin: 0 });
    s.addText(t, { x: x + 0.3, y: 3.05, w: 3.15, h: 0.5, fontSize: 19, bold: true, fontFace: F, color: TEXT, margin: 0 });
    s.addText(d, { x: x + 0.3, y: 3.6, w: 3.15, h: 1.35, fontSize: 13, fontFace: F, color: MUTED, margin: 0 });
  });
  s.addText("O que entra no piloto: dashboard + app do motoboy + link do cliente + suporte direto no WhatsApp.", {
    x: M, y: 5.6, w: W - 2 * M, h: 0.5, fontSize: 15, fontFace: F, color: TEXT, margin: 0,
  });
  rodape(s, "Valores do plano fundador — proposta desta POC, ajustável na conversa");
}

// -------------------------------------------------------- 11 · FECHAMENTO
{
  const s = pres.addSlide();
  s.background = { color: BG_DARK };
  pino(s, W / 2 - 0.55, 1.3, 1.1, ACCENT);
  s.addText("Semana que vem eu tô aí,", { x: M, y: 2.7, w: W - 2 * M, h: 0.9, fontSize: 44, bold: true, fontFace: F, color: "FFFFFF", align: "center", margin: 0 });
  s.addText("com o app rodando nos seus pedidos.", { x: M, y: 3.6, w: W - 2 * M, h: 0.8, fontSize: 30, fontFace: F, color: PRIMARY, bold: true, align: "center", margin: 0 });
  s.addText("Pedro · entregalocal · Cravinhos · SP", { x: M, y: 5.3, w: W - 2 * M, h: 0.5, fontSize: 17, fontFace: F, color: "FFFFFF", align: "center", margin: 0 });
  s.addText("Me chama no WhatsApp — agendo a demo ao vivo na sua loja (20 min).", { x: M, y: 5.9, w: W - 2 * M, h: 0.5, fontSize: 15, fontFace: F, color: "94A3B8", align: "center", margin: 0 });
}

pres.writeFile({ fileName: "docs/poc/deck/entregalocal-pitch.pptx" }).then(() => console.log("ok: docs/poc/deck/entregalocal-pitch.pptx"));
