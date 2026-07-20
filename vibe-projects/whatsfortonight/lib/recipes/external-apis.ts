/**
 * External Recipe API Clients
 * Provides unified interface for multiple recipe APIs
 */

import type { ExternalRecipe, SearchOptions } from '@/lib/types/external-recipe';
import { getApiNinjasApiKey, getSpoonacularApiKey } from '@/lib/config/env';
import * as apiNinjasApi from '@/lib/api/api-ninjas';
import { searchRecipesAsExternal, lookupMealByIdAsExternal } from '@/lib/api/themealdb';
import * as spoonacularApi from '@/lib/api/spoonacular';
import * as edamamApi from '@/lib/api/edamam';

export type { ExternalRecipe, SearchOptions } from '@/lib/types/external-recipe';

class SpoonacularClient {
  async searchRecipes(options: SearchOptions): Promise<ExternalRecipe[]> {
    return spoonacularApi.searchRecipes(options);
  }

  async getRecipeById(id: string): Promise<ExternalRecipe | null> {
    return spoonacularApi.getRecipeById(id);
  }
}

class EdamamClient {
  async searchRecipes(options: SearchOptions): Promise<ExternalRecipe[]> {
    return edamamApi.searchRecipes(options.query || 'food', options);
  }

  async getRecipeById(id: string): Promise<ExternalRecipe | null> {
    return edamamApi.getRecipeByUriId(id);
  }
}

class TheMealDBClient {
  async searchRecipes(options: SearchOptions): Promise<ExternalRecipe[]> {
    return searchRecipesAsExternal(options);
  }

  async getRecipeById(id: string): Promise<ExternalRecipe | null> {
    return lookupMealByIdAsExternal(id);
  }
}

class ApiNinjasClient {
  async searchRecipes(options: SearchOptions): Promise<ExternalRecipe[]> {
    return apiNinjasApi.searchRecipes(options);
  }

  async getRecipeById(id: string): Promise<ExternalRecipe | null> {
    return apiNinjasApi.getRecipeById(id);
  }
}

/**
 * Recipe Puppy API Client
 * 
 * FREE - No API key required!
 * Simple API to search through a database of over a million recipes.
 * API: http://www.recipepuppy.com/about/api/
 */
class RecipePuppyClient {
  // Note: Recipe Puppy only supports HTTP, not HTTPS
  private baseUrl = 'http://www.recipepuppy.com/api';

  async searchRecipes(options: SearchOptions): Promise<ExternalRecipe[]> {
    try {
      const params = new URLSearchParams();
      if (options.query) params.append('q', options.query);
      // Recipe Puppy supports ingredient search with 'i' parameter
      if (options.ingredients && options.ingredients.length > 0) {
        params.append('i', options.ingredients.join(','));
      }
      // Recipe Puppy uses 'p' for page (we'll use page 1)
      const page = Math.max(1, Math.floor((options.offset ?? 0) / 10) + 1);
      params.append('p', String(page));

      const response = await fetch(`${this.baseUrl}/?${params.toString()}`);

      if (!response.ok) {
        throw new Error(`Recipe Puppy API error: ${response.statusText}`);
      }

      const contentType = response.headers.get('content-type') ?? '';
      const raw = await response.text();
      const trimmed = raw.trimStart();
      if (
        !contentType.includes('json') &&
        (trimmed.startsWith('<') || !trimmed.startsWith('{'))
      ) {
        console.warn(
          'Recipe Puppy returned non-JSON (service may be down or blocked); skipping'
        );
        return [];
      }

      let data: { results?: unknown[] };
      try {
        data = JSON.parse(raw) as { results?: unknown[] };
      } catch {
        console.warn('Recipe Puppy response was not valid JSON; skipping');
        return [];
      }
      const recipes = (data.results || []) as Record<string, unknown>[];
      const maxResults = options.maxResults || 10;

      return recipes.slice(0, maxResults).map((recipe, index) => ({
        id:
          typeof recipe.href === 'string'
            ? Buffer.from(recipe.href).toString('base64').slice(0, 50)
            : `recipepuppy-${index}`,
        title: String(recipe.title ?? '').trim() || 'Untitled Recipe',
        description: undefined,
        image: typeof recipe.thumbnail === 'string' ? recipe.thumbnail : undefined,
        sourceUrl: typeof recipe.href === 'string' ? recipe.href : undefined,
        prepTime: undefined,
        cookTime: undefined,
        servings: undefined,
        cuisine: undefined,
        // Recipe Puppy provides ingredients as a comma-separated string
        ingredients:
          typeof recipe.ingredients === 'string'
          ? recipe.ingredients.split(',').map((ing: string) => ({
              name: ing.trim(),
              amount: undefined,
              unit: undefined,
            }))
          : [],
        instructions: undefined, // Recipe Puppy doesn't provide instructions
        provider: 'recipepuppy' as const,
      }));
    } catch (error) {
      console.error('Recipe Puppy search error:', error);
      return [];
    }
  }

  async getRecipeById(_id: string): Promise<ExternalRecipe | null> {
    // Recipe Puppy doesn't have a direct get-by-id endpoint
    // The ID is typically a base64-encoded URL, so we'd need to decode it
    // For now, return null as Recipe Puppy is primarily a search API
    void _id;
    console.warn('Recipe Puppy does not support getRecipeById - use search instead');
    return null;
  }
}

/**
 * DummyJSON Recipes API Client
 * 
 * FREE - No API key required!
 * Provides sample recipe data for testing and prototyping.
 * API: https://dummyjson.com/docs/recipes
 * Note: This is test/dummy data, not real recipes.
 */
class DummyJSONClient {
  private baseUrl = 'https://dummyjson.com/recipes';

  async searchRecipes(options: SearchOptions): Promise<ExternalRecipe[]> {
    try {
      const want = options.maxResults || 10;
      const skip = Math.max(0, options.offset ?? 0);
      const params = new URLSearchParams();
      if (options.query) params.append('q', options.query);
      params.append('limit', String(Math.min(100, want + 20)));
      params.append('skip', String(skip));

      const response = await fetch(`${this.baseUrl}/search?${params.toString()}`);

      if (!response.ok) {
        throw new Error(`DummyJSON API error: ${response.statusText}`);
      }

      const data = await response.json();
      const fromSearch: Record<string, unknown>[] = (data.recipes || []) as Record<
        string,
        unknown
      >[];
      const merged: Record<string, unknown>[] = [...fromSearch];

      if (merged.length < Math.min(8, want) && options.query?.trim()) {
        const listRes = await fetch(`${this.baseUrl}?limit=100`);
        if (listRes.ok) {
          const listData = (await listRes.json()) as { recipes?: Record<string, unknown>[] };
          const all = listData.recipes || [];
          const q = options.query.trim().toLowerCase();
          const extra = all.filter((recipe: Record<string, unknown>) => {
            const name = String(recipe.name ?? '').toLowerCase();
            const tags = Array.isArray(recipe.tags)
              ? (recipe.tags as string[]).join(' ').toLowerCase()
              : '';
            const ing = Array.isArray(recipe.ingredients)
              ? (recipe.ingredients as string[]).join(' ').toLowerCase()
              : '';
            return (
              name.includes(q) ||
              tags.includes(q) ||
              ing.includes(q)
            );
          });
          const seen = new Set(merged.map((r) => String(r.id)));
          for (const r of extra) {
            if (!seen.has(String(r.id))) {
              seen.add(String(r.id));
              merged.push(r);
            }
          }
        }
      }

      return merged.slice(0, want).map((recipe: Record<string, unknown>) => ({
        id: String(recipe.id ?? ''),
        title: String(recipe.name ?? 'Untitled Recipe'),
        description:
          typeof recipe.description === 'string' ? recipe.description : undefined,
        image: typeof recipe.image === 'string' ? recipe.image : undefined,
        sourceUrl: undefined,
        prepTime: undefined,
        cookTime:
          typeof recipe.cookTimeMinutes === 'number' ? recipe.cookTimeMinutes : undefined,
        servings: typeof recipe.servings === 'number' ? recipe.servings : undefined,
        cuisine: typeof recipe.cuisine === 'string' ? recipe.cuisine : undefined,
        ingredients: Array.isArray(recipe.ingredients)
          ? (recipe.ingredients as unknown[]).map((ing) => ({
              name: typeof ing === 'string' ? ing : String((ing as { name?: string }).name ?? ing),
              amount: undefined,
              unit: undefined,
            }))
          : [],
        instructions: Array.isArray(recipe.instructions)
          ? (recipe.instructions as string[])
          : [],
        nutrition: undefined,
        provider: 'dummyjson' as const,
      }));
    } catch (error) {
      console.error('DummyJSON search error:', error);
      return [];
    }
  }

  async getRecipeById(id: string): Promise<ExternalRecipe | null> {
    try {
      const response = await fetch(`${this.baseUrl}/${id}`);

      if (!response.ok) {
        throw new Error(`DummyJSON API error: ${response.statusText}`);
      }

      const recipe = await response.json();

      return {
        id: recipe.id.toString(),
        title: recipe.name || 'Untitled Recipe',
        description: recipe.description || undefined,
        image: recipe.image || undefined,
        sourceUrl: undefined,
        prepTime: undefined,
        cookTime: recipe.cookTimeMinutes || undefined,
        servings: recipe.servings || undefined,
        cuisine: recipe.cuisine || undefined,
        ingredients: (recipe.ingredients || []).map((ing: string) => ({
          name: ing,
          amount: undefined,
          unit: undefined,
        })),
        instructions: recipe.instructions || [],
        nutrition: undefined,
        provider: 'dummyjson' as const,
      };
    } catch (error) {
      console.error('DummyJSON getRecipeById error:', error);
      return null;
    }
  }
}

// Export singleton instances
export const spoonacularClient = new SpoonacularClient();
export const edamamClient = new EdamamClient();
export const themealdbClient = new TheMealDBClient();
export const apiNinjasClient = new ApiNinjasClient();
export const recipePuppyClient = new RecipePuppyClient();
export const dummyJsonClient = new DummyJSONClient();

/**
 * Unified search across all APIs
 *
 * Order when API Ninjas key is set: API Ninjas first (browse quota + DB-backed cache),
 * then Spoonacular / Edamam, then free tiers.
 * Otherwise: Spoonacular / Edamam, then TheMealDB, Recipe Puppy, DummyJSON.
 */
export async function searchExternalRecipes(
  options: SearchOptions
): Promise<ExternalRecipe[]> {
  const results: ExternalRecipe[] = [];
  const maxResults = options.maxResults || 10;
  const globalOff = options.offset ?? 0;

  const room = () => Math.max(0, maxResults - results.length);

  const dedupePush = (batch: ExternalRecipe[]) => {
    const seen = new Set(results.map((r) => `${r.provider}:${r.id}`));
    for (const r of batch) {
      const k = `${r.provider}:${r.id}`;
      if (!seen.has(k)) {
        seen.add(k);
        results.push(r);
      }
    }
  };

  if (room() > 0 && getApiNinjasApiKey()) {
    const n = Math.min(100, room());
    const ninjasResults = await apiNinjasClient.searchRecipes({
      ...options,
      maxResults: n,
      offset: globalOff,
    });
    dedupePush(ninjasResults);
  }

  if (room() > 0 && getSpoonacularApiKey()) {
    const n = Math.min(100, room());
    const spoonacularResults = await spoonacularClient.searchRecipes({
      ...options,
      maxResults: n,
      offset: globalOff,
    });
    dedupePush(spoonacularResults);
  }

  if (room() > 0 && process.env.EDAMAM_APP_ID && process.env.EDAMAM_APP_KEY) {
    const edamamResults = await edamamClient.searchRecipes({
      ...options,
      maxResults: room(),
      offset: 0,
    });
    dedupePush(edamamResults);
  }

  const freeTierOff = results.length > 0 ? 0 : globalOff;

  if (room() > 0) {
    const themealdbResults = await themealdbClient.searchRecipes({
      ...options,
      maxResults: room(),
      offset: freeTierOff,
    });
    dedupePush(themealdbResults);
  }

  if (room() > 0) {
    const recipePuppyResults = await recipePuppyClient.searchRecipes({
      ...options,
      maxResults: room(),
      offset: freeTierOff,
    });
    dedupePush(recipePuppyResults);
  }

  if (room() > 0) {
    const dummyJsonResults = await dummyJsonClient.searchRecipes({
      ...options,
      maxResults: room(),
      offset: freeTierOff,
    });
    dedupePush(dummyJsonResults);
  }

  return results.slice(0, maxResults);
}

/**
 * Get recipe by ID from specific provider
 */
export async function getExternalRecipeById(
  provider:
    | 'spoonacular'
    | 'edamam'
    | 'themealdb'
    | 'recipepuppy'
    | 'dummyjson'
    | 'apininjas',
  id: string
): Promise<ExternalRecipe | null> {
  switch (provider) {
    case 'spoonacular':
      return spoonacularClient.getRecipeById(id);
    case 'edamam':
      return edamamClient.getRecipeById(id);
    case 'themealdb':
      return themealdbClient.getRecipeById(id);
    case 'recipepuppy':
      return recipePuppyClient.getRecipeById(id);
    case 'dummyjson':
      return dummyJsonClient.getRecipeById(id);
    case 'apininjas':
      return apiNinjasClient.getRecipeById(id);
    default:
      return null;
  }
}

