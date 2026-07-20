export interface ParsedPantryLine {
  quantity: number;
  unit: string;
  name: string;
}

const UNIT_PATTERN =
  /^(\d+(?:\.\d+)?)\s*(kg|g|mg|l|L|ml|mL|cl|dl|pcs?|pieces?|x)?\s*(.+)$/i;

/** Compact: "500g chicken" (no space before unit) */
const COMPACT_UNIT =
  /^(\d+(?:\.\d+)?)(kg|g|mg|l|L|ml|mL|cl|dl)\s*(.+)$/i;

/**
 * Split bulk text into lines (commas or newlines).
 */
export function splitBulkText(text: string): string[] {
  return text
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Parse a single segment like "500g chicken breast" or "2 apples".
 */
export function parsePantryLine(segment: string): ParsedPantryLine {
  const s = segment.trim();
  if (!s) {
    return { quantity: 1, unit: '', name: '' };
  }

  const compact = s.match(COMPACT_UNIT);
  if (compact) {
    const qty = parseFloat(compact[1]);
    const u = compact[2].toLowerCase();
    const normalizedUnit = u === 'l' ? 'L' : u;
    return {
      quantity: Number.isFinite(qty) ? qty : 1,
      unit: normalizedUnit,
      name: compact[3].trim(),
    };
  }

  const m = s.match(UNIT_PATTERN);
  if (m && m[3] !== undefined) {
    const qty = parseFloat(m[1]);
    const u = (m[2] || '').toLowerCase();
    const rest = m[3].trim();
    const normalizedUnit =
      u === 'l' ? 'L' : u === 'pcs' || u === 'pc' || u === 'piece' || u === 'pieces' || u === 'x' ? 'pcs' : u;
    return {
      quantity: Number.isFinite(qty) ? qty : 1,
      unit: normalizedUnit || '',
      name: rest,
    };
  }

  // "2 apples" — number then space then name (no unit)
  const simple = /^(\d+(?:\.\d+)?)\s+(.+)$/.exec(s);
  if (simple) {
    return {
      quantity: parseFloat(simple[1]),
      unit: 'pcs',
      name: simple[2].trim(),
    };
  }

  return { quantity: 1, unit: '', name: s };
}
