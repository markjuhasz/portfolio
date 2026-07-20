import type { Nutrition, ProcessedRecipeInput } from '@/lib/types/recipe';

type IngredientBreakdown = NonNullable<Nutrition['ingredientBreakdown']>[number];
type NutritionEstimationResult = Pick<Nutrition, 'perServing' | 'meta'>;

function hasMeaningfulNutrition(nutrition: Nutrition | null | undefined): boolean {
  const perServing = nutrition?.perServing;
  if (!perServing) return false;
  return (
    Number.isFinite(perServing.calories) &&
    (perServing.calories ?? 0) > 0 &&
    ((perServing.protein ?? 0) > 0 ||
      (perServing.carbs ?? 0) > 0 ||
      (perServing.fat ?? 0) > 0)
  );
}

export function shouldEstimateNutrition(recipe: ProcessedRecipeInput): boolean {
  return !hasMeaningfulNutrition(recipe.nutrition);
}

export function buildNutritionEstimateFromBreakdown(input: {
  breakdown: IngredientBreakdown[];
  ingredientCountTotal: number;
  servings: number;
  cacheHitCount?: number;
  estimated: boolean;
}): NutritionEstimationResult | null {
  const successful = input.breakdown.filter((item) => item.success);
  if (successful.length === 0) return null;

  const totals = successful.reduce(
    (acc, item) => ({
      calories: acc.calories + (item.analysis.calories ?? 0),
      protein: acc.protein + (item.analysis.protein ?? 0),
      carbs: acc.carbs + (item.analysis.carbs ?? 0),
      fat: acc.fat + (item.analysis.fat ?? 0),
      sugarG: acc.sugarG + (item.analysis.sugarG ?? 0),
      fiberG: acc.fiberG + (item.analysis.fiberG ?? 0),
      sodiumMg: acc.sodiumMg + (item.analysis.sodiumMg ?? 0),
      potassiumMg: acc.potassiumMg + (item.analysis.potassiumMg ?? 0),
      cholesterolMg: acc.cholesterolMg + (item.analysis.cholesterolMg ?? 0),
    }),
    {
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      sugarG: 0,
      fiberG: 0,
      sodiumMg: 0,
      potassiumMg: 0,
      cholesterolMg: 0,
    }
  );
  const servings = Math.max(1, input.servings || 1);
  const missingIngredients = input.breakdown
    .filter((item) => !item.success)
    .map((item) => item.ingredientName);
  const hasTextFallback = successful.some((item) => item.method === 'nutrition');
  const hasStructured = successful.some((item) => item.method === 'nutritionitem');
  const coverageRatio = input.ingredientCountTotal > 0 ? successful.length / input.ingredientCountTotal : 0;

  return {
    perServing: {
      calories: Math.round(totals.calories / servings) || 0,
      protein: Math.round((totals.protein / servings) * 10) / 10 || 0,
      carbs: Math.round((totals.carbs / servings) * 10) / 10 || 0,
      fat: Math.round((totals.fat / servings) * 10) / 10 || 0,
      sugarG: Math.round((totals.sugarG / servings) * 10) / 10 || 0,
      fiberG: Math.round((totals.fiberG / servings) * 10) / 10 || 0,
      sodiumMg: Math.round((totals.sodiumMg / servings) * 10) / 10 || 0,
      potassiumMg: Math.round((totals.potassiumMg / servings) * 10) / 10 || 0,
      cholesterolMg: Math.round((totals.cholesterolMg / servings) * 10) / 10 || 0,
    },
    meta: {
      source: input.estimated ? 'estimated' : 'apininjas',
      method: input.estimated
        ? 'ingredient-estimate'
        : hasTextFallback && hasStructured
          ? 'mixed'
          : hasStructured
            ? 'nutritionitem'
            : 'nutrition',
      confidence:
        successful.length === input.ingredientCountTotal
          ? hasTextFallback
            ? 'medium'
            : 'high'
          : successful.length >= Math.ceil(input.ingredientCountTotal / 2)
            ? 'medium'
            : 'low',
      ingredientCountAnalyzed: successful.length,
      ingredientCountTotal: input.ingredientCountTotal,
      missingIngredients,
      enrichedAt: new Date().toISOString(),
      cacheHitCount: input.cacheHitCount ?? 0,
      isEstimated: input.estimated,
      coverageRatio: Math.max(0, Math.min(1, coverageRatio)),
    },
  };
}
