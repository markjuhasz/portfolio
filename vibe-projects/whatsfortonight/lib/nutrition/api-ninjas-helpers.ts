import type { ApiNinjasNutritionHit } from '@/lib/api/api-ninjas-nutrition';

export type MacroSummary = {
  servingSizeG: number | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  sugarG: number | null;
  fiberG: number | null;
  sodiumMg: number | null;
  potassiumMg: number | null;
  cholesterolMg: number | null;
};

function numberOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function buildQuantityText(quantity: number, unit: string): string {
  const safeQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  const trimmedUnit = unit.trim();
  const formattedQuantity =
    safeQuantity % 1 === 0
      ? safeQuantity.toString()
      : safeQuantity.toFixed(2).replace(/\.?0+$/, '');

  if (!trimmedUnit) return formattedQuantity;

  const lowerUnit = trimmedUnit.toLowerCase();
  const compactUnits = new Set(['g', 'kg', 'mg', 'ml', 'l', 'oz', 'lb']);
  return compactUnits.has(lowerUnit)
    ? `${formattedQuantity}${trimmedUnit}`
    : `${formattedQuantity} ${trimmedUnit}`;
}

export function summarizeNutritionHits(hits: ApiNinjasNutritionHit[]): MacroSummary {
  return hits.reduce<MacroSummary>(
    (acc, hit) => ({
      servingSizeG:
        (acc.servingSizeG ?? 0) + (numberOrNull(hit.serving_size_g) ?? 0) || null,
      calories: (acc.calories ?? 0) + (numberOrNull(hit.calories) ?? 0) || null,
      protein: (acc.protein ?? 0) + (numberOrNull(hit.protein_g) ?? 0) || null,
      carbs:
        (acc.carbs ?? 0) + (numberOrNull(hit.carbohydrates_total_g) ?? 0) || null,
      fat: (acc.fat ?? 0) + (numberOrNull(hit.fat_total_g) ?? 0) || null,
      sugarG: (acc.sugarG ?? 0) + (numberOrNull(hit.sugar_g) ?? 0) || null,
      fiberG: (acc.fiberG ?? 0) + (numberOrNull(hit.fiber_g) ?? 0) || null,
      sodiumMg: (acc.sodiumMg ?? 0) + (numberOrNull(hit.sodium_mg) ?? 0) || null,
      potassiumMg:
        (acc.potassiumMg ?? 0) + (numberOrNull(hit.potassium_mg) ?? 0) || null,
      cholesterolMg:
        (acc.cholesterolMg ?? 0) + (numberOrNull(hit.cholesterol_mg) ?? 0) || null,
    }),
    {
      servingSizeG: null,
      calories: null,
      protein: null,
      carbs: null,
      fat: null,
      sugarG: null,
      fiberG: null,
      sodiumMg: null,
      potassiumMg: null,
      cholesterolMg: null,
    }
  );
}

export function hasUsableSummary(summary: MacroSummary): boolean {
  return ['calories', 'protein', 'carbs', 'fat'].some((key) => {
    const value = summary[key as keyof MacroSummary];
    return typeof value === 'number' && value > 0;
  });
}
