import {
  formatQuantity,
  indexInMeasurementSpan,
  parseMeasurementSpans,
} from '@/lib/measurements';
import type { Ingredient } from '@/lib/types/recipe';

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * True when `ingredientStart` is immediately after a parsed measurement span
 * with only whitespace between (e.g. "200 g flour" — do not prefix "flour" again).
 */
function isImmediatelyAfterMeasurement(
  text: string,
  ingredientStart: number,
  spans: ReturnType<typeof parseMeasurementSpans>
): boolean {
  for (const s of spans) {
    if (s.end > ingredientStart) continue;
    const between = text.slice(s.end, ingredientStart);
    if (between.trim() === '') return true;
  }
  return false;
}

/**
 * Prefixes bare ingredient names in instruction prose with scaled quantities from
 * the recipe ingredient list (longest ingredient names first).
 */
export function enrichInstructionTextWithIngredients(
  text: string,
  ingredients: Ingredient[]
): string {
  if (!text.trim() || !ingredients.length) return text;

  const spans = parseMeasurementSpans(text);
  const sorted = [...ingredients]
    .filter((i) => i.name?.trim())
    .sort((a, b) => b.name.trim().length - a.name.trim().length);

  type Insert = { index: number; prefix: string };
  const insertions: Insert[] = [];

  for (const ing of sorted) {
    const name = ing.name.trim();
    const re = new RegExp(`\\b${escapeRegex(name)}\\b`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const start = m.index;
      if (indexInMeasurementSpan(spans, start)) continue;
      if (isImmediatelyAfterMeasurement(text, start, spans)) continue;
      const unit = ing.unit?.trim() ?? '';
      const qty = formatQuantity(ing.quantity);
      const prefix = unit ? `${qty} ${unit} ` : `${qty} `;
      insertions.push({ index: start, prefix });
    }
  }

  insertions.sort((a, b) => b.index - a.index);
  const used = new Set<number>();
  let result = text;
  for (const ins of insertions) {
    if (used.has(ins.index)) continue;
    used.add(ins.index);
    result = result.slice(0, ins.index) + ins.prefix + result.slice(ins.index);
  }
  return result;
}
