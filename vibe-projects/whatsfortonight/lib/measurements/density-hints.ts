/**
 * Approximate density (grams per ml) for volume→mass when ingredient context exists.
 * Values are rough cooking defaults, not lab precision.
 */
const KEYWORD_DENSITY: Array<{ test: RegExp; gPerMl: number }> = [
  {
    test: /\bwater\b|\bbroth\b|\bstock\b|\bvinegar\b|\bwine\b|\bjuice\b/i,
    gPerMl: 1.0,
  },
  { test: /\bmilk\b|\bcream\b|\bhalf-and-half\b|\bcoconut milk\b/i, gPerMl: 1.03 },
  { test: /\boil\b|\bolive oil\b|\bvegetable oil\b|\bcanola\b|\bsunflower\b/i, gPerMl: 0.92 },
  { test: /\bhoney\b|\bsyrup\b|\bmaple\b/i, gPerMl: 1.4 },
  { test: /\bbutter\b|\bmargarine\b/i, gPerMl: 0.91 },
  { test: /\bsugar\b|\bbrown sugar\b|\bicing\b|\bconfectioners\b/i, gPerMl: 0.85 },
  { test: /\bflour\b|\bwheat\b|\ball-purpose\b|\bap flour\b/i, gPerMl: 0.53 },
  { test: /\brice\b|\boats\b|\boatmeal\b|\brolled oats\b/i, gPerMl: 0.35 },
  { test: /\bsalt\b|\bkosher\b/i, gPerMl: 1.2 },
  { test: /\byogurt\b|\bsour cream\b|\bcream cheese\b/i, gPerMl: 1.05 },
];

const DEFAULT_G_PER_ML = 1;

export function gramsPerMlForIngredient(ingredientName: string | undefined): number {
  if (!ingredientName?.trim()) return DEFAULT_G_PER_ML;
  const s = ingredientName.trim();
  for (const { test, gPerMl } of KEYWORD_DENSITY) {
    if (test.test(s)) return gPerMl;
  }
  return DEFAULT_G_PER_ML;
}
