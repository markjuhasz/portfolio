import type { MeasurementSpan } from './types';

/**
 * Longest-first so "fluid ounces" wins over "ounces", "tbsp" over "b", etc.
 * Short tokens like `g` and `l` must appear after longer words that contain them.
 */
const UNIT_PHRASES: string[] = [
  'degrees fahrenheit',
  'degrees f',
  'degrees celsius',
  'degrees c',
  'fahrenheit',
  'celsius',
  '\u00b0f',
  '\u00b0c',
  'fluid ounces',
  'fluid ounce',
  'milliliters',
  'milliliter',
  'millilitres',
  'millilitre',
  'tablespoons',
  'tablespoon',
  'teaspoons',
  'teaspoon',
  'kilograms',
  'kilogram',
  'grams',
  'gram',
  'pounds',
  'pound',
  'ounces',
  'ounce',
  'gallons',
  'gallon',
  'quarts',
  'quart',
  'cups',
  'cup',
  'pints',
  'pint',
  'liters',
  'liter',
  'litres',
  'litre',
  'tbsp',
  'tsp',
  'lbs',
  'gal',
  'fl oz',
  'ml',
  'cl',
  'dl',
  'kg',
  'qt',
  'pt',
  'lb',
  'oz',
  'g',
  'l',
  'F',
  'C',
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const UNIT_BODY = UNIT_PHRASES.map((p) =>
  escapeRegex(p).replace(/\s+/g, '\\s+')
).join('|');

/** Quantity + unit in running text (instruction steps). */
const MEASUREMENT_REGEX = new RegExp(
  `(\\d+(?:\\.\\d+)?)\\s*(${UNIT_BODY})\\b`,
  'gi'
);

const TIME_UNIT =
  /^(minute|minutes|min|mins|hour|hours|hr|hrs|second|seconds|sec|secs)\b/i;

export function parseMeasurementSpans(text: string): MeasurementSpan[] {
  const spans: MeasurementSpan[] = [];
  const re = new RegExp(MEASUREMENT_REGEX.source, MEASUREMENT_REGEX.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    const quantity = parseFloat(m[1]);
    const unitRaw = m[2].trim();
    if (!Number.isFinite(quantity)) continue;
    if (TIME_UNIT.test(unitRaw)) continue;
    spans.push({
      start,
      end,
      raw: m[0],
      quantity,
      unitRaw,
    });
  }
  return spans;
}

/** True if this character index falls inside any measurement span. */
export function indexInMeasurementSpan(
  spans: MeasurementSpan[],
  index: number
): boolean {
  return spans.some((s) => index >= s.start && index < s.end);
}
