/**
 * Delivery parser from OCR text (marketplace batch photo) —
 * PURE FUNCTION (docs/concepcao.md § capture). Patterns covered:
 *
 *   1. Maria Souza             ← name (line without street indicator)
 *   Rua Tiradentes, 145        ← address (street indicator)
 *   2) João Pereira
 *   R. Cerqueira Cesar, 5O     ← OCR: O in place of 0
 *
 * OCR noise handled: O→0 and l/I/|→1 in numbers; ignored headers
 * (ENTREGAS, LOTE, PEDIDOS, date etc.).
 */

export interface RascunhoEntrega {
  /** customer name (line preceding address) — null if not found */
  nome: string | null;
  /** normalized address (street + number + complement), without the name */
  endereco: string;
  /** original address line (audit/manual correction in UI) */
  bruto: string;
}

const VIAS = [
  'avenida', 'av.', 'av', 'rua', 'r.', 'r', 'travessa', 'trav.',
  'praça', 'praca', 'pça', 'alameda', 'estrada', 'estr.', 'rodovia',
  'rod.', 'beco', 'viela', 'quadra', 'conj.', 'conjunto', 'jardim', 'j.d.',
];

const CABECALHO = /^(entrega|lote|pedido|rota|hoje|lista|relacao|relação|\d{1,2}\/\d{1,2}(\/\d{2,4})?|total|cliente?s|endereço|endereco)\b/i;

/** O/l → 0 and I/|/l → 1 inside numeric token (only if token contains a digit). */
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
  // "1. ", "2) ", "3 - ", "4–" at the beginning
  return linha.replace(/^\s*\d{1,3}\s*[.)\-–:]\s*/, '').trim();
}

/**
 * Extracts pairs (name, address) from OCR text. Addresses without a prior
 * valid name get name=null. Numbers inside the address are sanitized
 * (O→0). Header and empty lines do not become deliveries.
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
      // sanitizes numbers: "145" stays; "5O"→"50"; "I2"→"12"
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
      ultimoNome = null; // consumed
      continue;
    }
    const candidato = semPrefixoItem(linha);
    // headers and noise lines are not names
    if (CABECALHO.test(linha) || /^\d+[.,]?$/.test(candidato)) continue;
    if (candidato.length >= 3 && !ehEndereco(candidato)) {
      ultimoNome = candidato;
    }
  }
  return entregas;
}
