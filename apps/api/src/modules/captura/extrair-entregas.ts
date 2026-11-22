/**
 * Parser de entregas a partir de texto OCR (foto do lote do marketplace) —
 * FUNÇÃO PURA (docs/concepcao.md § captura). Padrões que cobre:
 *
 *   1. Maria Souza             ← nome (linha sem indicador de via)
 *   Rua Tiradentes, 145        ← endereço (indicador de via)
 *   2) João Pereira
 *   R. Cerqueira Cesar, 5O     ← OCR: O no lugar de 0
 *
 * Ruído de OCR tratado: O→0 e l/I/|→1 em números; cabeçalhos ignorados
 * (ENTREGAS, LOTE, PEDIDOS, data etc.).
 */

export interface RascunhoEntrega {
  /** nome do cliente (linha anterior ao endereço) — null se não achou */
  nome: string | null;
  /** endereço normalizado (via + número + complemento), sem o nome */
  endereco: string;
  /** linha original do endereço (auditoria/correção manual na UI) */
  bruto: string;
}

const VIAS = [
  'avenida', 'av.', 'av', 'rua', 'r.', 'r', 'travessa', 'trav.',
  'praça', 'praca', 'pça', 'alameda', 'estrada', 'estr.', 'rodovia',
  'rod.', 'beco', 'viela', 'quadra', 'conj.', 'conjunto', 'jardim', 'j.d.',
];

const CABECALHO = /^(entrega|lote|pedido|rota|hoje|lista|relacao|relação|\d{1,2}\/\d{1,2}(\/\d{2,4})?|total|cliente?s|endereço|endereco)\b/i;

/** O/l → 0 e I/|/l → 1 dentro de token numérico (só se há dígito no token). */
function consertarNumero(tok: string): string {
  if (!/\d/.test(tok)) return tok;
  return tok.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
}

function ehEndereco(linha: string): boolean {
  const l = linha.toLowerCase().trim();
  return VIAS.some((v) => l.startsWith(v + ' ') || l.startsWith(v + ','));
}

function limpar(linha: string): string {
  return linha.replace(/\s+/g, ' ').trim();
}

function semPrefixoItem(linha: string): string {
  // "1. ", "2) ", "3 - ", "4–" no início
  return linha.replace(/^\s*\d{1,3}\s*[.)\-–:]\s*/, '').trim();
}

/**
 * Extrai pares (nome, endereço) do texto OCR. Endereços sem nome anterior
 * válido ficam com nome=null. Números dentro do endereço são saneados
 * (O→0). Linhas de cabeçalho e vazias não viram entregas.
 */
export function extrairEntregas(textoOcr: string): RascunhoEntrega[] {
  const linhas = textoOcr
    .split(/\r?\n/)
    .map(limpar)
    .filter((l) => l.length > 3);

  const entregas: RascunhoEntrega[] = [];
  let ultimoNome: string | null = null;

  for (const linha of linhas) {
    if (ehEndereco(linha)) {
      const enderecoLimpo = semPrefixoItem(linha);
      // saneia números: "145" fica; "5O"→"50"; "I2"→"12"
      const saneado = enderecoLimpo
        .split(' ')
        .map((t) =>
          /^(?=.*\d)[\dOolI|]{1,6}[.,;]?$/.test(t) ? consertarNumero(t) : t,
        )
        .join(' ');
      entregas.push({
        nome: ultimoNome,
        endereco: saneado,
        bruto: linha,
      });
      ultimoNome = null; // consumido
      continue;
    }
    const candidato = semPrefixoItem(linha);
    // cabeçalhos e linhas de ruído não são nomes
    if (CABECALHO.test(linha) || /^\d+[.,]?$/.test(candidato)) continue;
    if (candidato.length >= 3 && !ehEndereco(candidato)) {
      ultimoNome = candidato;
    }
  }
  return entregas;
}
