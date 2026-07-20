import { getRecipeCacheRow, setRecipeCache, ttlDays, logApiRequest } from '@/lib/cache/external-cache';
import type { ExternalRecipe } from '@/lib/types/external-recipe';
import type { SearchOptions } from '@/lib/types/external-recipe';
import {
  themealdbMealToExternalRecipe,
  themealdbSearchHitToExternalRecipe,
} from '@/lib/mappers/recipe.mapper';

export const THEMEALDB_BASE = 'https://www.themealdb.com/api/json/v1/1/';

async function fetchThemealJson<T>(path: string, label: string): Promise<T> {
  const started = Date.now();
  const url = path.startsWith('http') ? path : `${THEMEALDB_BASE}${path.replace(/^\//, '')}`;
  try {
    const res = await fetch(url, { next: { revalidate: 0 } });
    const durationMs = Date.now() - started;
    void logApiRequest({
      provider: 'themealdb',
      endpoint: url,
      statusCode: res.status,
      durationMs,
    });
    if (!res.ok) {
      throw new Error(`TheMealDB ${label}: ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as T;
  } catch (e) {
    const durationMs = Date.now() - started;
    void logApiRequest({
      provider: 'themealdb',
      endpoint: url,
      durationMs,
      errorMessage: e instanceof Error ? e.message : String(e),
    });
    throw e;
  }
}

export async function searchMealsByName(query: string): Promise<Record<string, unknown>[]> {
  const q = query.trim() || 'a';
  const data = await fetchThemealJson<{ meals: Record<string, unknown>[] | null }>(
    `search.php?s=${encodeURIComponent(q)}`,
    'search'
  );
  return data.meals ?? [];
}

export async function lookupMealById(id: string): Promise<Record<string, unknown> | null> {
  const cacheKey = `lookup:${id}`;
  const cached = await getRecipeCacheRow('themealdb', 'lookup', cacheKey);
  if (cached?.raw_json && typeof cached.raw_json === 'object') {
    return cached.raw_json as Record<string, unknown>;
  }

  const data = await fetchThemealJson<{ meals: Record<string, unknown>[] | null }>(
    `lookup.php?i=${encodeURIComponent(id)}`,
    'lookup'
  );
  const meal = data.meals?.[0] ?? null;
  if (meal) {
    try {
      await setRecipeCache(
        'themealdb',
        'lookup',
        cacheKey,
        meal,
        null,
        ttlDays(7)
      );
    } catch {
      /* cache optional */
    }
  }
  return meal;
}

export async function filterMealsByIngredient(
  ingredient: string
): Promise<Record<string, unknown>[]> {
  const data = await fetchThemealJson<{ meals: Record<string, unknown>[] | null }>(
    `filter.php?i=${encodeURIComponent(ingredient.trim())}`,
    'filter'
  );
  return data.meals ?? [];
}

export async function listCategories(): Promise<Record<string, unknown>[]> {
  const data = await fetchThemealJson<{ categories: { strCategory: string }[] | null }>(
    'categories.php',
    'categories'
  );
  return (data.categories ?? []) as unknown as Record<string, unknown>[];
}

export async function randomMeal(): Promise<Record<string, unknown> | null> {
  const data = await fetchThemealJson<{ meals: Record<string, unknown>[] | null }>(
    'random.php',
    'random'
  );
  return data.meals?.[0] ?? null;
}

export async function searchRecipesAsExternal(options: SearchOptions): Promise<ExternalRecipe[]> {
  const searchTerm = options.query || 'chicken';
  const maxResults = options.maxResults || 10;
  const off = Math.max(0, options.offset ?? 0);
  const cacheKey = `search:${searchTerm}:${off}:${maxResults}`;

  try {
    const cached = await getRecipeCacheRow('themealdb', 'search', cacheKey);
    if (cached?.normalized_json && Array.isArray(cached.normalized_json)) {
      return cached.normalized_json as ExternalRecipe[];
    }
  } catch (e) {
    console.warn('TheMealDB cache read failed:', e);
  }

  let meals: Record<string, unknown>[] = [];
  try {
    meals = await searchMealsByName(searchTerm);
  } catch (e) {
    console.error('TheMealDB search failed:', e);
    return [];
  }

  const slice = meals.slice(off, off + maxResults);
  const out = slice.map((m) => themealdbSearchHitToExternalRecipe(m));
  try {
    await setRecipeCache(
      'themealdb',
      'search',
      cacheKey,
      meals,
      out,
      ttlDays(7)
    );
  } catch {
    /* optional */
  }
  return out;
}

export async function lookupMealByIdAsExternal(id: string): Promise<ExternalRecipe | null> {
  const meal = await lookupMealById(id);
  if (!meal) return null;
  return themealdbMealToExternalRecipe(meal);
}
