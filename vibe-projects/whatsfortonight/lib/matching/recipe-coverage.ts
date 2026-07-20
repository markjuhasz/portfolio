/**
 * Unified coverage scores for recipe ingredient lists vs pantry/shelf names
 * or store product names. Uses the same string rules as store-match (subset
 * of matching.ts, now delegated to one implementation).
 */

import type { Recipe, RecipeData } from '@/lib/types/recipe';
import {
  ingredientCoveredByNameSet,
  storeAvailabilityRatio,
} from '@/lib/shopping/store-match';

export type IngredientLike = { name: string };

/** Extract display names from recipe_data.ingredients */
export function ingredientNamesFromRecipeData(
  recipeData: RecipeData | null | undefined
): string[] {
  const ing = recipeData?.ingredients;
  if (!ing?.length) return [];
  return ing.map((i) => i.name).filter((n) => n?.trim());
}

export function ingredientNamesFromList(
  ingredients: IngredientLike[] | null | undefined
): string[] {
  if (!ingredients?.length) return [];
  return ingredients.map((i) => i.name).filter((n) => n?.trim());
}

/**
 * Fraction of recipe ingredients "covered" by a set of available names
 * (pantry + shelf items, or store products) — same algorithm everywhere.
 */
export function coverageRatio(
  ingredientNames: string[],
  availableNamesLower: Set<string>
): number {
  return storeAvailabilityRatio(ingredientNames, availableNamesLower);
}

export { ingredientCoveredByNameSet };

export function pantryCoverageRatio(
  ingredientNames: string[],
  pantryItemsLower: Set<string>
): number {
  return coverageRatio(ingredientNames, pantryItemsLower);
}

export function storeCoverageRatio(
  ingredientNames: string[],
  storeProductNamesLower: Set<string>
): number {
  return coverageRatio(ingredientNames, storeProductNamesLower);
}

/** Match percentage 0–100 for RecipeMatch-style consumers */
export function coveragePercent(
  ingredientNames: string[],
  availableNamesLower: Set<string>
): number {
  const r = coverageRatio(ingredientNames, availableNamesLower);
  return Math.round(r * 10000) / 100;
}

export function coverageForRecipe(
  recipe: Pick<Recipe, 'recipe_data'>,
  availableNamesLower: Set<string>
): {
  ratio: number;
  percent: number;
  matching: string[];
  missing: string[];
} {
  const names = ingredientNamesFromRecipeData(recipe.recipe_data);
  if (names.length === 0) {
    return { ratio: 1, percent: 100, matching: [], missing: [] };
  }
  const matching: string[] = [];
  const missing: string[] = [];
  for (const raw of names) {
    if (ingredientCoveredByNameSet(raw, availableNamesLower)) {
      matching.push(raw);
    } else {
      missing.push(raw);
    }
  }
  const ratio = matching.length / names.length;
  return {
    ratio,
    percent: Math.round(ratio * 10000) / 100,
    matching,
    missing,
  };
}
