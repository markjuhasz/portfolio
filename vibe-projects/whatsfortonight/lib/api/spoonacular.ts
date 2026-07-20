import { getSpoonacularApiKey } from '@/lib/config/env';
import { getRecipeCacheRow, setRecipeCache, ttlDays, logApiRequest } from '@/lib/cache/external-cache';
import type { ExternalRecipe, SearchOptions } from '@/lib/types/external-recipe';

/** Central place for Spoonacular paths — update here when API changes. */
export const spoonacularEndpoints = {
  complexSearch: '/recipes/complexSearch',
  recipeInformation: (id: string | number) => `/recipes/${id}/information`,
  recipeNutrition: (id: string | number) => `/recipes/${id}/nutritionWidget.json`,
  mealPlanGenerate: '/mealplanner/generate',
} as const;

const BASE = 'https://api.spoonacular.com';

function apiKey(): string | undefined {
  return getSpoonacularApiKey();
}

export async function searchRecipes(
  options: SearchOptions
): Promise<ExternalRecipe[]> {
  const key = apiKey();
  if (!key) return [];

  const off = options.offset ?? 0;
  const num = Math.min(100, Math.max(1, options.maxResults ?? 10));
  const cacheKey = `search:${options.query ?? ''}:${options.cuisine ?? ''}:${options.diet ?? ''}:${options.maxPrepTime ?? ''}:${off}:${num}`;
  const cached = await getRecipeCacheRow('spoonacular', 'search', cacheKey);
  if (cached?.normalized_json && Array.isArray(cached.normalized_json)) {
    return cached.normalized_json as ExternalRecipe[];
  }

  const params = new URLSearchParams();
  if (options.query) params.append('query', options.query);
  if (options.cuisine) params.append('cuisine', options.cuisine);
  if (options.diet) params.append('diet', options.diet);
  if (options.maxPrepTime) params.append('maxReadyTime', options.maxPrepTime.toString());
  if (options.ingredients?.length) {
    params.append('includeIngredients', options.ingredients.join(','));
  }
  params.append('number', String(num));
  params.append('offset', String(off));
  params.append('addRecipeInformation', 'true');

  const url = `${BASE}${spoonacularEndpoints.complexSearch}?${params.toString()}&apiKey=${encodeURIComponent(key)}`;
  const started = Date.now();
  try {
    const response = await fetch(url);
    const durationMs = Date.now() - started;
    void logApiRequest({
      provider: 'spoonacular',
      endpoint: spoonacularEndpoints.complexSearch,
      statusCode: response.status,
      durationMs,
    });
    if (!response.ok) return [];

    const data = await response.json();
    const mapped: ExternalRecipe[] = (data.results || []).map((recipe: Record<string, unknown>) => ({
      id: String(recipe.id),
      title: String(recipe.title ?? ''),
      description:
        typeof recipe.summary === 'string'
          ? recipe.summary.replace(/<[^>]*>/g, '').substring(0, 200)
          : undefined,
      image: typeof recipe.image === 'string' ? recipe.image : undefined,
      sourceUrl: typeof recipe.sourceUrl === 'string' ? recipe.sourceUrl : undefined,
      prepTime: recipe.preparationMinutes as number | undefined,
      cookTime: recipe.cookingMinutes as number | undefined,
      servings: recipe.servings as number | undefined,
      cuisine: Array.isArray(recipe.cuisines) ? (recipe.cuisines[0] as string) : undefined,
      provider: 'spoonacular' as const,
    }));

    try {
      await setRecipeCache('spoonacular', 'search', cacheKey, data, mapped, ttlDays(3));
    } catch {
      /* optional */
    }
    return mapped;
  } catch (e) {
    console.error('Spoonacular searchRecipes:', e);
    return [];
  }
}

export async function searchRecipesByIngredients(
  ingredients: string[],
  options: { maxResults?: number } = {}
): Promise<ExternalRecipe[]> {
  const key = apiKey();
  if (!key) return [];
  const params = new URLSearchParams();
  params.append('ingredients', ingredients.join(','));
  params.append('number', String(options.maxResults ?? 10));
  params.append('ranking', '1');
  params.append('ignorePantry', 'true');
  const url = `${BASE}/recipes/findByIngredients?${params.toString()}&apiKey=${encodeURIComponent(key)}`;
  const started = Date.now();
  try {
    const response = await fetch(url);
    void logApiRequest({
      provider: 'spoonacular',
      endpoint: '/recipes/findByIngredients',
      statusCode: response.status,
      durationMs: Date.now() - started,
    });
    if (!response.ok) return [];
    const data = await response.json();
    return (Array.isArray(data) ? data : []).map((recipe: Record<string, unknown>) => ({
      id: String(recipe.id),
      title: String(recipe.title ?? ''),
      image: typeof recipe.image === 'string' ? recipe.image : undefined,
      provider: 'spoonacular' as const,
    }));
  } catch (e) {
    console.error('Spoonacular searchRecipesByIngredients:', e);
    return [];
  }
}

export async function getRecipeInformation(id: string | number): Promise<Record<string, unknown> | null> {
  const key = apiKey();
  if (!key) return null;
  const url = `${BASE}${spoonacularEndpoints.recipeInformation(id)}?apiKey=${encodeURIComponent(key)}&includeNutrition=true`;
  const started = Date.now();
  try {
    const response = await fetch(url);
    void logApiRequest({
      provider: 'spoonacular',
      endpoint: spoonacularEndpoints.recipeInformation(id),
      statusCode: response.status,
      durationMs: Date.now() - started,
    });
    if (!response.ok) return null;
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function getRecipeNutrition(id: string | number): Promise<Record<string, unknown> | null> {
  const key = apiKey();
  if (!key) return null;
  const url = `${BASE}${spoonacularEndpoints.recipeNutrition(id)}?apiKey=${encodeURIComponent(key)}`;
  const started = Date.now();
  try {
    const response = await fetch(url);
    void logApiRequest({
      provider: 'spoonacular',
      endpoint: spoonacularEndpoints.recipeNutrition(id),
      statusCode: response.status,
      durationMs: Date.now() - started,
    });
    if (!response.ok) return null;
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Optional meal plan — placeholder for future use */
export async function generateMealPlan(params: Record<string, unknown>): Promise<unknown> {
  void params;
  const key = apiKey();
  if (!key) return null;
  return null;
}

/** Maps Spoonacular information JSON → ExternalRecipe (same shape as legacy client). */
export function mapInformationToExternalRecipe(recipe: Record<string, unknown>): ExternalRecipe {
  const nutrition = recipe.nutrition as Record<string, unknown> | undefined;
  const nutrients = (nutrition?.nutrients as Record<string, unknown>[]) || [];
  const findN = (name: string) =>
    nutrients.find((n) => n.name === name)?.amount as number | undefined;

  return {
    id: String(recipe.id ?? ''),
    title: String(recipe.title ?? ''),
    description:
      typeof recipe.summary === 'string'
        ? recipe.summary.replace(/<[^>]*>/g, '').substring(0, 500)
        : undefined,
    image: typeof recipe.image === 'string' ? recipe.image : undefined,
    sourceUrl: typeof recipe.sourceUrl === 'string' ? recipe.sourceUrl : undefined,
    prepTime: recipe.preparationMinutes as number | undefined,
    cookTime: recipe.cookingMinutes as number | undefined,
    servings: recipe.servings as number | undefined,
    cuisine: Array.isArray(recipe.cuisines) ? (recipe.cuisines[0] as string) : undefined,
    ingredients: Array.isArray(recipe.extendedIngredients)
      ? (recipe.extendedIngredients as Record<string, unknown>[]).map((ing) => ({
          name: String(ing.name ?? 'Unknown ingredient'),
          amount: ing.amount as number | undefined,
          unit: typeof ing.unit === 'string' ? ing.unit : undefined,
        }))
      : undefined,
    instructions: recipe.instructions
      ? Array.isArray(recipe.instructions)
        ? (recipe.instructions as unknown[]).map((x) => String(x || '').trim()).filter(Boolean)
        : String(recipe.instructions)
            .split('\n')
            .map((line: string) => line.trim())
            .filter(Boolean)
      : undefined,
    nutrition: nutrition
      ? {
          calories: findN('Calories'),
          protein: findN('Protein'),
          carbs: findN('Carbohydrates'),
          fat: findN('Fat'),
        }
      : undefined,
    provider: 'spoonacular',
  };
}

export async function getRecipeById(id: string): Promise<ExternalRecipe | null> {
  const cacheKey = `lookup:${id}`;
  const cached = await getRecipeCacheRow('spoonacular', 'lookup', cacheKey);
  if (cached?.normalized_json && typeof cached.normalized_json === 'object') {
    return cached.normalized_json as ExternalRecipe;
  }

  const info = await getRecipeInformation(id);
  if (!info) return null;
  const ext = mapInformationToExternalRecipe(info);
  try {
    await setRecipeCache('spoonacular', 'lookup', cacheKey, info, ext, ttlDays(7));
  } catch {
    /* optional */
  }
  return ext;
}
