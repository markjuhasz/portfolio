import { convertMeasurement } from './convert';
import { measurementFamily } from './normalize';

export type ComparisonAxis = 'g' | 'ml';

/**
 * Pick a single numeric axis so recipe and pantry lines can be summed.
 * - All mass/volume mixes use grams (volume converted via ingredient density).
 * - Pure volume (recipe + every storage line) uses milliliters so cup↔ml stays exact.
 */
export function pickComparisonAxis(
  recipeUnit: string,
  storageLines: { unit: string }[]
): ComparisonAxis | null {
  const rf = measurementFamily(recipeUnit);
  if (rf !== 'mass' && rf !== 'volume') return null;

  const storageFams = storageLines.map((l) =>
    measurementFamily(l.unit?.trim() ?? '')
  );
  if (storageFams.length === 0) return null;
  if (storageFams.some((f) => f === 'unknown' || f === 'count')) return null;

  if (rf === 'volume' && storageFams.every((f) => f === 'volume')) return 'ml';
  return 'g';
}

export function amountOnComparisonAxis(
  quantity: number,
  unit: string,
  axis: ComparisonAxis,
  ingredientName: string
): number | null {
  const target = axis === 'g' ? 'g' : 'ml';
  const r = convertMeasurement(quantity, unit, target, {
    ingredientName,
  });
  if (!r || !Number.isFinite(r.quantity)) return null;
  return r.quantity;
}

export function amountFromAxisToRecipeUnit(
  quantityOnAxis: number,
  axis: ComparisonAxis,
  recipeUnit: string,
  ingredientName: string
): number | null {
  const fromUnit = axis === 'g' ? 'g' : 'ml';
  const r = convertMeasurement(quantityOnAxis, fromUnit, recipeUnit, {
    ingredientName,
  });
  if (!r || !Number.isFinite(r.quantity)) return null;
  return r.quantity;
}
