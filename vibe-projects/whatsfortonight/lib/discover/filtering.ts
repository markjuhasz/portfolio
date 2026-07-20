import type { DiscoverFilterOptions } from '@/lib/discover/types';
import { totalRecipeMinutes } from '@/lib/discover/signals';

type DiscoverRecipeLike = {
  title?: string | null;
  cuisine?: string | null;
  category?: string | null;
  difficulty?: string | null;
  recipe_data?: {
    ingredients?: Array<string | { name?: string | null }>;
  } | null;
  prep_time?: number | null;
  cook_time?: number | null;
  pantry_coverage?: number;
  availability_at_store?: number;
  calories_per_serving?: number | null;
  protein_g_per_serving?: number | null;
  health_score?: number;
  all_missing_available_at_store?: boolean;
  lower_sugar?: boolean;
  dietary_flags?: Partial<Record<string, boolean>>;
};

function includesInsensitive(left: string | null | undefined, right: string | undefined): boolean {
  if (!right?.trim()) return true;
  return (left || '').toLowerCase().includes(right.trim().toLowerCase());
}

function collectRecipeIngredientNames(recipe: DiscoverRecipeLike): string[] {
  const rawIngredients = recipe.recipe_data?.ingredients;
  if (!Array.isArray(rawIngredients)) return [];
  return rawIngredients
    .map((ingredient) => {
      if (typeof ingredient === 'string') return ingredient;
      if (ingredient && typeof ingredient === 'object') return ingredient.name ?? '';
      return '';
    })
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function recipeMatchesDiscoverFilters(
  recipe: DiscoverRecipeLike,
  filters: DiscoverFilterOptions
): boolean {
  if (Array.isArray(filters.cuisines) && filters.cuisines.length > 0) {
    const matchesAnyCuisine = filters.cuisines.some((cuisine) =>
      includesInsensitive(recipe.cuisine, cuisine)
    );
    if (!matchesAnyCuisine) return false;
  } else if (!includesInsensitive(recipe.cuisine, filters.cuisine)) {
    return false;
  }
  if (!includesInsensitive(recipe.category, filters.mealType)) return false;
  if (!includesInsensitive(recipe.difficulty, filters.difficulty)) return false;

  const ingredientNames = collectRecipeIngredientNames(recipe);
  const includeIngredients = filters.includeIngredients ?? [];
  if (includeIngredients.length > 0) {
    const matchesAllIncluded = includeIngredients.every((term) =>
      ingredientNames.some((name) => name.includes(term.toLowerCase()))
    );
    if (!matchesAllIncluded) return false;
  }
  const excludeIngredients = filters.excludeIngredients ?? [];
  if (excludeIngredients.length > 0) {
    const hasExcluded = excludeIngredients.some((term) =>
      ingredientNames.some((name) => name.includes(term.toLowerCase()))
    );
    if (hasExcluded) return false;
  }

  const totalMinutes = totalRecipeMinutes(recipe);
  if (
    typeof filters.maxPrepTime === 'number' &&
    totalMinutes != null &&
    totalMinutes > filters.maxPrepTime
  ) {
    return false;
  }

  if (
    typeof filters.maxCalories === 'number' &&
    typeof recipe.calories_per_serving === 'number' &&
    recipe.calories_per_serving > filters.maxCalories
  ) {
    return false;
  }

  const minProtein = filters.highProtein
    ? Math.max(filters.minProtein ?? 0, 25)
    : filters.minProtein;
  if (
    typeof minProtein === 'number' &&
    typeof recipe.protein_g_per_serving === 'number' &&
    recipe.protein_g_per_serving < minProtein
  ) {
    return false;
  }

  if (
    typeof filters.minPantryCoverage === 'number' &&
    typeof recipe.pantry_coverage === 'number' &&
    recipe.pantry_coverage < filters.minPantryCoverage
  ) {
    return false;
  }

  if (filters.storeMatchOnly) {
    if (recipe.all_missing_available_at_store === false) return false;
    if (
      recipe.all_missing_available_at_store == null &&
      typeof recipe.availability_at_store === 'number' &&
      recipe.availability_at_store < 0.98
    ) {
      return false;
    }
  }

  if (
    typeof filters.storeMatchMin === 'number' &&
    typeof recipe.availability_at_store === 'number' &&
    recipe.availability_at_store < filters.storeMatchMin
  ) {
    return false;
  }

  if (filters.lowerSugar && recipe.lower_sugar === false) return false;

  const dietary = filters.dietary || {};
  for (const [key, enabled] of Object.entries(dietary)) {
    if (!enabled) continue;
    if (recipe.dietary_flags?.[key] === false) return false;
  }

  return true;
}

export function scoreDiscoverRecipe(
  recipe: DiscoverRecipeLike,
  options: { healthierFirst?: boolean } = {}
): number {
  let score = 0;
  score += (recipe.pantry_coverage ?? 0) * 38;
  score += (recipe.availability_at_store ?? 0) * 18;
  score += ((recipe.health_score ?? 55) / 100) * (options.healthierFirst ? 24 : 15);
  score += Math.min((recipe.protein_g_per_serving ?? 0) / 30, 1) * 10;
  if (recipe.all_missing_available_at_store) score += 6;

  const totalMinutes = totalRecipeMinutes(recipe);
  if (totalMinutes != null) {
    score += Math.max(0, 18 - Math.min(totalMinutes, 90) / 5);
  }

  return Math.round(score * 100) / 100;
}

export function sortDiscoverRecipes<T extends DiscoverRecipeLike>(
  recipes: T[],
  options: { healthierFirst?: boolean } = {}
): T[] {
  return [...recipes].sort((left, right) => {
    const byScore =
      scoreDiscoverRecipe(right, options) - scoreDiscoverRecipe(left, options);
    if (byScore !== 0) return byScore;

    const leftMinutes = totalRecipeMinutes(left) ?? Number.MAX_SAFE_INTEGER;
    const rightMinutes = totalRecipeMinutes(right) ?? Number.MAX_SAFE_INTEGER;
    if (leftMinutes !== rightMinutes) return leftMinutes - rightMinutes;

    return (left.title || '').localeCompare(right.title || '');
  });
}
