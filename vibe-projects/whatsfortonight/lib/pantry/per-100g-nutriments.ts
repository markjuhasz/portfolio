/** Pure helper — safe for client components (no DB / server-only imports). */
export function buildPer100gFromNutriments(
  nutriments: Record<string, unknown>
): Record<string, number | null> {
  const keys = [
    'energy-kj_100g',
    'energy-kcal_100g',
    'fat_100g',
    'saturated-fat_100g',
    'carbohydrates_100g',
    'sugars_100g',
    'fiber_100g',
    'proteins_100g',
    'salt_100g',
    'sodium_100g',
  ];
  const out: Record<string, number | null> = {};
  for (const k of keys) {
    const v = nutriments[k];
    out[k] = typeof v === 'number' ? v : null;
  }
  return out;
}
