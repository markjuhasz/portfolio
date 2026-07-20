import { sql } from '@/lib/db';
import {
  getNutritionForItem,
  getNutritionFromText,
} from '@/lib/api/api-ninjas-nutrition';
import { getApiNinjasApiKey } from '@/lib/config/env';
import {
  buildQuantityText,
  hasUsableSummary,
  summarizeNutritionHits,
  type MacroSummary,
} from '@/lib/nutrition/api-ninjas-helpers';
import {
  buildNutritionEstimateFromBreakdown,
  shouldEstimateNutrition,
} from '@/lib/nutrition/recipe-nutrition-estimation';
import { resolveIngredientIdByName } from '@/lib/pantry/resolve-ingredient';
import type {
  Ingredient,
  Nutrition,
  ProcessedRecipeInput,
} from '@/lib/types/recipe';

type IngredientBreakdown = NonNullable<Nutrition['ingredientBreakdown']>[number];
type IngredientAnalysis = IngredientBreakdown['analysis'];

const GENERIC_UNITS = new Set([
  '',
  'item',
  'items',
  'piece',
  'pieces',
  'pc',
  'pcs',
  'whole',
  'clove',
  'cloves',
  'head',
  'heads',
  'bunch',
  'bunches',
]);



function shouldUseNutritionItem(ingredient: Ingredient): boolean {
  const unit = ingredient.unit.trim().toLowerCase();
  if (!unit) return false;
  return !GENERIC_UNITS.has(unit);
}

async function persistIngredientProfile(
  ingredient: Ingredient,
  summary: MacroSummary,
  confidence: 'low' | 'medium' | 'high'
): Promise<void> {
  const ingredientId = await resolveIngredientIdByName(ingredient.name);
  const servingSizeG = summary.servingSizeG;
  if (!ingredientId || !servingSizeG || servingSizeG <= 0) return;

  const per100g = {
    calories:
      summary.calories == null ? null : Math.round((summary.calories / servingSizeG) * 1000) / 10,
    protein:
      summary.protein == null ? null : Math.round((summary.protein / servingSizeG) * 1000) / 10,
    carbs:
      summary.carbs == null ? null : Math.round((summary.carbs / servingSizeG) * 1000) / 10,
    fat: summary.fat == null ? null : Math.round((summary.fat / servingSizeG) * 1000) / 10,
    sugarG:
      summary.sugarG == null ? null : Math.round((summary.sugarG / servingSizeG) * 1000) / 10,
    fiberG:
      summary.fiberG == null ? null : Math.round((summary.fiberG / servingSizeG) * 1000) / 10,
    sodiumMg:
      summary.sodiumMg == null ? null : Math.round((summary.sodiumMg / servingSizeG) * 1000) / 10,
    potassiumMg:
      summary.potassiumMg == null
        ? null
        : Math.round((summary.potassiumMg / servingSizeG) * 1000) / 10,
    cholesterolMg:
      summary.cholesterolMg == null
        ? null
        : Math.round((summary.cholesterolMg / servingSizeG) * 1000) / 10,
  };

  await sql`
    INSERT INTO public.ingredient_nutrition_profiles (
      ingredient_id,
      source,
      serving_basis,
      confidence,
      nutrition_json,
      updated_at
    )
    VALUES (
      ${ingredientId}::uuid,
      'apininjas',
      '100g',
      ${confidence},
      ${JSON.stringify(per100g)}::jsonb,
      NOW()
    )
    ON CONFLICT (ingredient_id, source, serving_basis) DO UPDATE SET
      confidence = EXCLUDED.confidence,
      nutrition_json = EXCLUDED.nutrition_json,
      updated_at = NOW()
  `;
}

function completeMacroSummary(analysis: IngredientAnalysis): MacroSummary {
  return {
    servingSizeG: analysis.servingSizeG ?? null,
    calories: analysis.calories ?? null,
    protein: analysis.protein ?? null,
    carbs: analysis.carbs ?? null,
    fat: analysis.fat ?? null,
    sugarG: analysis.sugarG ?? null,
    fiberG: analysis.fiberG ?? null,
    sodiumMg: analysis.sodiumMg ?? null,
    potassiumMg: analysis.potassiumMg ?? null,
    cholesterolMg: analysis.cholesterolMg ?? null,
  };
}

async function analyzeIngredient(
  ingredient: Ingredient
): Promise<{
  breakdown: IngredientBreakdown;
  cacheHit: boolean;
}> {
  const quantityText = buildQuantityText(ingredient.quantity, ingredient.unit);
  const method = shouldUseNutritionItem(ingredient) ? 'nutritionitem' : 'nutrition';
  const query =
    method === 'nutritionitem'
      ? ingredient.name
      : `${quantityText} ${ingredient.name}`.trim();

  const response =
    method === 'nutritionitem'
      ? await getNutritionForItem(ingredient.name, quantityText)
      : await getNutritionFromText(query);

  const summary = summarizeNutritionHits(response.hits);
  const success = hasUsableSummary(summary);
  const confidence: 'low' | 'medium' | 'high' = success
    ? method === 'nutritionitem'
      ? 'high'
      : 'medium'
    : 'low';

  return {
    breakdown: {
      ingredientId: ingredient.id,
      ingredientName: ingredient.name,
      query,
      quantityText,
      source: 'apininjas',
      method,
      success,
      confidence,
      notes: success ? null : 'No usable nutrition returned for this ingredient.',
      analysis: summary,
    },
    cacheHit: response.cacheHit,
  };
}

export async function enrichRecipeWithApiNinjasNutrition(
  recipe: ProcessedRecipeInput,
  options: {
    persistIngredientProfiles?: boolean;
  } = {}
): Promise<ProcessedRecipeInput> {
  if (!getApiNinjasApiKey()) return recipe;
  if (!Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) return recipe;

  const breakdown: IngredientBreakdown[] = [];
  let cacheHitCount = 0;

  for (const ingredient of recipe.ingredients) {
    if (!ingredient.name.trim()) continue;
    try {
      const analyzed = await analyzeIngredient(ingredient);
      breakdown.push(analyzed.breakdown);
      if (analyzed.cacheHit) cacheHitCount += 1;

      if (
        options.persistIngredientProfiles &&
        analyzed.breakdown.success &&
        (analyzed.breakdown.method === 'nutritionitem' ||
          analyzed.breakdown.analysis.servingSizeG)
      ) {
        try {
          await persistIngredientProfile(
            ingredient,
            completeMacroSummary(analyzed.breakdown.analysis),
            analyzed.breakdown.confidence
          );
        } catch (error) {
          console.warn('Ingredient nutrition profile upsert skipped:', error);
        }
      }
    } catch (error) {
      breakdown.push({
        ingredientId: ingredient.id,
        ingredientName: ingredient.name,
        query: ingredient.name,
        quantityText: buildQuantityText(ingredient.quantity, ingredient.unit),
        source: 'apininjas',
        method: shouldUseNutritionItem(ingredient) ? 'nutritionitem' : 'nutrition',
        success: false,
        confidence: 'low',
        notes: error instanceof Error ? error.message : 'Nutrition lookup failed.',
        analysis: {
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
        },
      });
    }
  }

  const isEstimated = shouldEstimateNutrition(recipe);
  const estimate = buildNutritionEstimateFromBreakdown({
    breakdown,
    ingredientCountTotal: recipe.ingredients.length,
    servings: recipe.baseServings || 1,
    cacheHitCount,
    estimated: isEstimated,
  });
  if (!estimate) return recipe;
  const nextNutrition: Nutrition = { ...estimate, ingredientBreakdown: breakdown };

  return {
    ...recipe,
    nutrition: nextNutrition,
  };
}

export {
  buildNutritionEstimateFromBreakdown,
  shouldEstimateNutrition,
} from '@/lib/nutrition/recipe-nutrition-estimation';
