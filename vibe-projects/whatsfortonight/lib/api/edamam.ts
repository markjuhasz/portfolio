import { getEdamamCredentials } from '@/lib/config/env';
import { getRecipeCacheRow, setRecipeCache, ttlDays, logApiRequest } from '@/lib/cache/external-cache';
import type { ExternalRecipe, SearchOptions } from '@/lib/types/external-recipe';

const RECIPE_BASE = 'https://api.edamam.com/api/recipes/v2';

export const edamamEndpoints = {
  recipeSearch: RECIPE_BASE,
  recipeByUri: `${RECIPE_BASE}/by-uri`,
  foodNutrients: 'https://api.edamam.com/api/food-database/v2/nutrients',
  foodParser: 'https://api.edamam.com/api/food-database/v2/parser',
} as const;

function creds(): { appId: string; appKey: string } | null {
  const { appId, appKey } = getEdamamCredentials();
  if (!appId || !appKey) return null;
  return { appId, appKey };
}

export async function searchRecipes(
  query: string,
  filters: SearchOptions & { maxResults?: number } = {}
): Promise<ExternalRecipe[]> {
  const c = creds();
  if (!c) return [];

  const from = filters.offset ?? 0;
  const take = filters.maxResults ?? 10;
  const cacheKey = `search:${query}:${filters.cuisine ?? ''}:${filters.diet ?? ''}:${filters.maxPrepTime ?? ''}:${from}:${take}`;
  const cached = await getRecipeCacheRow('edamam', 'search', cacheKey);
  if (cached?.normalized_json && Array.isArray(cached.normalized_json)) {
    return cached.normalized_json as ExternalRecipe[];
  }

  const params = new URLSearchParams();
  if (query) params.append('q', query);
  if (filters.cuisine) params.append('cuisineType', filters.cuisine);
  if (filters.diet) params.append('diet', filters.diet);
  if (filters.maxPrepTime) params.append('time', `<${filters.maxPrepTime}`);
  params.append('app_id', c.appId);
  params.append('app_key', c.appKey);
  params.append('type', 'public');

  const started = Date.now();
  try {
    const mapped: ExternalRecipe[] = [];
    let fromCursor = from;
    const maxPages = 4;
    let lastRaw: Record<string, unknown> | null = null;

    for (let page = 0; page < maxPages && mapped.length < take; page++) {
      const pageSize = Math.min(100, take - mapped.length);
      const pageParams = new URLSearchParams(params);
      pageParams.set('from', String(fromCursor));
      pageParams.set('to', String(fromCursor + pageSize));

      const url = `${edamamEndpoints.recipeSearch}?${pageParams.toString()}`;
      const response = await fetch(url);
      void logApiRequest({
        provider: 'edamam',
        endpoint: 'recipeSearch',
        statusCode: response.status,
        durationMs: Date.now() - started,
      });
      if (!response.ok) break;

      const data = (await response.json()) as {
        hits?: { recipe: Record<string, unknown> }[];
        count?: number;
        to?: number;
      };
      lastRaw = data as Record<string, unknown>;

      const batch: ExternalRecipe[] = (data.hits || []).map(
        (hit: { recipe: Record<string, unknown> }) => {
          const recipe = hit.recipe;
          const uri = String(recipe.uri ?? '');
          const id = uri.includes('#recipe_') ? uri.split('#recipe_')[1] || uri : uri;
          return {
            id,
            title: String(recipe.label ?? ''),
            image: typeof recipe.image === 'string' ? recipe.image : undefined,
            sourceUrl: typeof recipe.url === 'string' ? recipe.url : undefined,
            prepTime: recipe.totalTime as number | undefined,
            servings: recipe.yield as number | undefined,
            cuisine: Array.isArray(recipe.cuisineType)
              ? (recipe.cuisineType[0] as string)
              : undefined,
            provider: 'edamam' as const,
          };
        }
      );

      if (batch.length === 0) break;

      const seen = new Set(mapped.map((r) => r.id));
      for (const r of batch) {
        if (!seen.has(r.id)) {
          seen.add(r.id);
          mapped.push(r);
        }
      }

      const total = typeof data.count === 'number' ? data.count : undefined;
      const nextFrom =
        typeof data.to === 'number' && !Number.isNaN(data.to) ? data.to : fromCursor + batch.length;
      fromCursor = nextFrom;
      if (mapped.length >= take) break;
      if (total != null && fromCursor >= total) break;
      if (batch.length < pageSize) break;
    }

    try {
      await setRecipeCache('edamam', 'search', cacheKey, lastRaw ?? {}, mapped, ttlDays(2));
    } catch {
      /* optional */
    }
    return mapped.slice(0, take);
  } catch (e) {
    console.error('Edamam searchRecipes:', e);
    return [];
  }
}

export async function getRecipeByUriId(id: string): Promise<ExternalRecipe | null> {
  const c = creds();
  if (!c) return null;

  const uri = id.includes('http')
    ? id
    : `http://www.edamam.com/ontologies/edamam.owl#recipe_${id}`;
  const params = new URLSearchParams({
    r: uri,
    app_id: c.appId,
    app_key: c.appKey,
  });

  const url = `${edamamEndpoints.recipeByUri}?${params.toString()}`;
  const started = Date.now();
  try {
    const response = await fetch(url);
    void logApiRequest({
      provider: 'edamam',
      endpoint: 'by-uri',
      statusCode: response.status,
      durationMs: Date.now() - started,
    });
    if (!response.ok) return null;
    const data = await response.json();
    const recipe = data[0]?.recipe as Record<string, unknown> | undefined;
    if (!recipe) return null;

    const recipeId = id.includes('#recipe_')
      ? id.split('#recipe_')[1]
      : id.includes('recipe_')
        ? id.split('recipe_')[1]
        : id;

    return {
      id: recipeId,
      title: String(recipe.label ?? 'Untitled Recipe'),
      image: typeof recipe.image === 'string' ? recipe.image : undefined,
      sourceUrl: typeof recipe.url === 'string' ? recipe.url : undefined,
      prepTime: (recipe.totalTime as number) || 0,
      servings: (recipe.yield as number) || 4,
      cuisine: Array.isArray(recipe.cuisineType)
        ? (recipe.cuisineType[0] as string)
        : '',
      ingredients: Array.isArray(recipe.ingredients)
        ? (recipe.ingredients as Record<string, unknown>[]).map((ing) => ({
            name: String(ing.food ?? ing.text ?? 'Unknown ingredient'),
            amount: ing.quantity as number | undefined,
            unit: typeof ing.measure === 'string' ? ing.measure : undefined,
          }))
        : undefined,
      instructions: Array.isArray(recipe.instructionLines)
        ? (recipe.instructionLines as string[])
        : typeof recipe.instructions === 'string'
          ? [recipe.instructions]
          : [],
      nutrition: recipe.totalNutrients
        ? {
            calories: ((recipe.calories as number) || 0) / ((recipe.yield as number) || 1),
            protein:
              ((recipe.totalNutrients as Record<string, { quantity?: number }>).PROCNT?.quantity ||
                0) / ((recipe.yield as number) || 1),
            carbs:
              ((recipe.totalNutrients as Record<string, { quantity?: number }>).CHOCDF?.quantity ||
                0) / ((recipe.yield as number) || 1),
            fat:
              ((recipe.totalNutrients as Record<string, { quantity?: number }>).FAT?.quantity ||
                0) / ((recipe.yield as number) || 1),
          }
        : undefined,
      provider: 'edamam',
    };
  } catch (e) {
    console.error('Edamam getRecipeByUriId:', e);
    return null;
  }
}

/** Food Database API — placeholder for future nutrition-by-query */
export async function getFoodNutrition(queryOrUpc: string): Promise<unknown> {
  void queryOrUpc;
  const c = creds();
  if (!c) return null;
  return null;
}
