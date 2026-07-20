import type { Ingredient, ProcessedRecipeInput, RecipeData } from '@/lib/types/recipe';

export const DISCOVERY_MIN_INGREDIENTS = 3;

type IngredientLike = Pick<Ingredient, 'name'> | { name?: string | null };

export function countValidIngredientNames(
  ingredients: IngredientLike[] | null | undefined
): number {
  if (!ingredients?.length) return 0;
  return ingredients.filter((ingredient) => ingredient.name?.trim()).length;
}

export function ingredientsMeetDiscoveryQuality(
  ingredients: IngredientLike[] | null | undefined,
  minIngredients: number = DISCOVERY_MIN_INGREDIENTS
): boolean {
  return countValidIngredientNames(ingredients) >= minIngredients;
}

export function recipeDataMeetsDiscoveryQuality(
  recipeData: RecipeData | null | undefined,
  minIngredients: number = DISCOVERY_MIN_INGREDIENTS
): boolean {
  return ingredientsMeetDiscoveryQuality(recipeData?.ingredients, minIngredients);
}

export function processedRecipeMeetsDiscoveryQuality(
  processed: ProcessedRecipeInput | null | undefined,
  minIngredients: number = DISCOVERY_MIN_INGREDIENTS
): boolean {
  return ingredientsMeetDiscoveryQuality(processed?.ingredients, minIngredients);
}
