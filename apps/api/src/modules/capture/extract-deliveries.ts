/**
 * Delivery parser from OCR text (marketplace batch photo) —
 * PURE FUNCTION (docs/architecture-concept.md § capture). Patterns covered:
 *
 *   1. Maria Souza             ← name (line without street indicator)
 *   Rua Tiradentes, 145        ← address (street indicator)
 *   2) João Pereira
 *   R. Cerqueira Cesar, 5O     ← OCR: O in place of 0
 *
 * OCR noise handled: O→0 and l/I/|→1 in numbers; ignored headers
 * (ENTREGAS, LOTE, PEDIDOS, date etc. on real Brazilian receipts).
 */

export interface DeliveryDraft {
  /** customer name (line preceding address) — null if not found */
  name: string | null;
  /** normalized address (street + number + complement), without the name */
  address: string;
  /** original address line (audit/manual correction in UI) */
  raw: string;
}

// Preserved Brazilian street prefixes for parsing real local delivery receipts
const STREET_PREFIXES = [
  'avenida', 'av.', 'av', 'rua', 'r.', 'r', 'travessa', 'trav.',
  'praça', 'praca', 'pça', 'alameda', 'estrada', 'estr.', 'rodovia',
  'rod.', 'beco', 'viela', 'quadra', 'conj.', 'conjunto', 'jardim', 'j.d.',
];

// Preserved Brazilian receipt headers to filter noise lines
const HEADER_PATTERN = /^(entrega|lote|pedido|rota|hoje|lista|relacao|relação|\d{1,2}\/\d{1,2}(\/\d{2,4})?|total|cliente?s|endereço|endereco)\b/i;

/** O/l → 0 and I/|/l → 1 inside numeric token (only if token contains a digit). */
function fixNumber(tok: string): string {
  if (!/\d/.test(tok)) return tok;
  return tok.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
}

function isAddress(line: string): boolean {
  const l = line.toLowerCase().trim();
  return STREET_PREFIXES.some(
    (v) => l.startsWith(v + ' ') || l.startsWith(v + ','),
  );
}

function cleanLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

function stripItemPrefix(line: string): string {
  // "1. ", "2) ", "3 - ", "4–" at the beginning
  return line.replace(/^\s*\d{1,3}\s*[.)\-–:]\s*/, '').trim();
}

/**
 * Extracts pairs (name, address) from OCR text. Addresses without a prior
 * valid name get name=null. Numbers inside the address are sanitized
 * (O→0). Header and empty lines do not become deliveries.
 */
export function extractDeliveries(ocrText: string): DeliveryDraft[] {
  const lines = ocrText
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length > 3);

  const deliveries: DeliveryDraft[] = [];
  let lastName: string | null = null;

  for (const line of lines) {
    if (isAddress(line)) {
      const cleanAddress = stripItemPrefix(line);
      // sanitizes numbers: "145" stays; "5O"→"50"; "I2"→"12"
      const sanitized = cleanAddress
        .split(' ')
        .map((t) =>
          /^(?=.*\d)[\dOolI|]{1,6}[.,;]?$/.test(t) ? fixNumber(t) : t,
        )
        .join(' ');
      deliveries.push({
        name: lastName,
        address: sanitized,
        raw: line,
      });
      lastName = null; // consumed
      continue;
    }
    const candidate = stripItemPrefix(line);
    // headers and noise lines are not names
    if (HEADER_PATTERN.test(line) || /^\d+[.,]?$/.test(candidate)) continue;
    if (candidate.length >= 3 && !isAddress(candidate)) {
      lastName = candidate;
    }
  }
  return deliveries;
}
