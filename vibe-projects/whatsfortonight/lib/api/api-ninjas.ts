import { createHash } from 'node:crypto';

import { getApiNinjasApiKey } from '@/lib/config/env';
import {
  getRecipeCacheRow,
  setRecipeCache,
  ttlDays,
  logApiRequest,
} from '@/lib/cache/external-cache';
import type { ExternalRecipe, SearchOptions } from '@/lib/types/external-recipe';

const PROVIDER = 'apininjas' as const;
const BASE = 'https://api.api-ninjas.com/v3/recipe';

function normalizeTitleKey(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 200);
}

/** Stable id: API has no recipe id; hash title + instructions prefix. */
export function stableApiNinjasRecipeId(title: string, instructions: string): string {
  return createHash('sha256')
    .update(`${title}\n${(instructions || '').slice(0, 900)}`)
    .digest('hex')
    .slice(0, 32);
}

export function instructionsToLines(instructions: unknown): string[] {
  const rawLines = Array.isArray(instructions)
    ? instructions.map((line) => String(line))
    : typeof instructions === 'string'
      ? instructions.split(/\n+/)
      : [];
  return rawLines
    .map((line) => line.replace(/^\s*\d+[\).\s]+/, '').trim())
    .filter((line) => line.length > 0);
}

function mapIngredient(line: unknown): { name: string; amount?: number; unit?: string } {
  if (line && typeof line === 'object') {
    const row = line as Record<string, unknown>;
    const name = String(row.name ?? '').trim();
    const amount = typeof row.quantity === 'number' ? row.quantity : undefined;
    const unit = typeof row.unit === 'string' ? row.unit : undefined;
    return {
      name: name || String(line),
      amount,
      unit,
    };
  }
  return {
    name: typeof line === 'string' ? line.trim() : String(line),
    amount: undefined,
    unit: undefined,
  };
}

function mapNutrition(raw: Record<string, unknown> | null | undefined): ExternalRecipe['nutrition'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const num = (v: unknown): number | undefined => {
    if (typeof v === 'number' && !Number.isNaN(v)) return v;
    if (typeof v === 'string') {
      const n = parseFloat(v);
      return Number.isNaN(n) ? undefined : n;
    }
    return undefined;
  };
  return {
    calories: num(raw.calories),
    protein: num(raw.protein ?? raw.protein_g),
    carbs:
      num(raw.carbs ?? raw.carbohydrates_g ?? raw.total_carbohydrates ?? raw.carbohydrates_total_g),
    fat: num(raw.fat ?? raw.fat_total_g),
  };
}

export function rowToExternalRecipe(row: Record<string, unknown>): ExternalRecipe {
  const title = String(row.title ?? 'Untitled recipe').trim() || 'Untitled recipe';
  const instructionsText = typeof row.instructions === 'string' ? row.instructions : '';
  const lines = instructionsToLines(row.instructions);
  const id = stableApiNinjasRecipeId(title, instructionsText);

  const ingRaw = row.ingredients;
  const ingredients: ExternalRecipe['ingredients'] = Array.isArray(ingRaw)
    ? (ingRaw as unknown[]).map(mapIngredient).filter((ingredient) => ingredient.name.trim())
    : [];

  let servings: number | undefined;
  if (typeof row.servings === 'number' && !Number.isNaN(row.servings)) {
    servings = row.servings;
  } else if (typeof row.servings === 'string') {
    const m = row.servings.match(/(\d+(?:\.\d+)?)/);
    if (m) servings = parseFloat(m[1]);
  }

  const nutrition =
    row.nutrition && typeof row.nutrition === 'object'
      ? mapNutrition(row.nutrition as Record<string, unknown>)
      : undefined;

  return {
    id,
    title,
    description: undefined,
    image: typeof row.image === 'string' ? row.image : undefined,
    sourceUrl: undefined,
    prepTime: undefined,
    cookTime: undefined,
    servings,
    cuisine: typeof row.cuisine === 'string' ? row.cuisine : undefined,
    category: typeof row.category === 'string' ? row.category : undefined,
    ingredients,
    instructions: lines.length ? lines : instructionsToLines(instructionsText),
    nutrition,
    provider: PROVIDER,
  };
}

async function persistRecipeBodies(
  rows: Record<string, unknown>[],
  mapped: ExternalRecipe[]
): Promise<void> {
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const ext = mapped[i];
    if (!raw || !ext) continue;
    try {
      await setRecipeCache(
        PROVIDER,
        'recipe_body',
        ext.id,
        raw,
        ext,
        ttlDays(90)
      );
    } catch {
      /* cache optional */
    }
  }
}

function hasUsableRecipeShape(recipe: ExternalRecipe): boolean {
  return Boolean(
    recipe.instructions?.length &&
      recipe.ingredients?.length &&
      recipe.ingredients.every((ingredient) => !ingredient.name.includes('[object Object]'))
  );
}

async function fetchRecipeJsonFromNetwork(
  title: string,
  apiKey: string,
  opts: { limit?: number; offset?: number }
): Promise<Record<string, unknown>[]> {
  const tryUrls: string[] = [];

  const u1 = new URLSearchParams();
  u1.set('title', title);
  if (opts.limit != null) u1.set('limit', String(opts.limit));
  if (opts.offset != null && opts.offset > 0) u1.set('offset', String(opts.offset));
  tryUrls.push(`${BASE}?${u1.toString()}`);

  if (opts.limit != null || (opts.offset != null && opts.offset > 0)) {
    const u2 = new URLSearchParams();
    u2.set('title', title);
    tryUrls.push(`${BASE}?${u2.toString()}`);
  }

  let lastStatus = 0;
  for (const url of tryUrls) {
    const started = Date.now();
    try {
      const res = await fetch(url, {
        headers: { 'X-Api-Key': apiKey },
        next: { revalidate: 0 },
      });
      const durationMs = Date.now() - started;
      lastStatus = res.status;
      void logApiRequest({
        provider: PROVIDER,
        endpoint: '/v3/recipe',
        statusCode: res.status,
        durationMs,
        meta: { title: title.slice(0, 80) },
      });

      if (!res.ok) continue;

      const data: unknown = await res.json();
      if (Array.isArray(data)) {
        return data as Record<string, unknown>[];
      }
      if (data && typeof data === 'object' && 'error' in (data as object)) {
        continue;
      }
      return [];
    } catch (e) {
      void logApiRequest({
        provider: PROVIDER,
        endpoint: '/v3/recipe',
        durationMs: Date.now() - started,
        errorMessage: e instanceof Error ? e.message : String(e),
      });
    }
  }

  if (lastStatus) {
    void logApiRequest({
      provider: PROVIDER,
      endpoint: '/v3/recipe',
      statusCode: lastStatus,
      meta: { title: title.slice(0, 80), note: 'all variants failed' },
    });
  }
  return [];
}

/**
 * Search API Ninjas recipe API. Results are cached in Postgres (`external_recipe_cache`)
 * and surfaced again via `external_recipe_facets` after discover/search upserts — minimizes
 * repeat HTTP calls (monthly quota).
 */
export async function searchRecipes(options: SearchOptions): Promise<ExternalRecipe[]> {
  const apiKey = getApiNinjasApiKey();
  if (!apiKey) return [];

  const maxResults = Math.min(100, Math.max(1, options.maxResults ?? 10));
  const offset = Math.max(0, options.offset ?? 0);

  const titleRaw =
    options.query?.trim() ||
    options.cuisine?.trim() ||
    options.ingredients?.find((s) => s.trim())?.trim() ||
    'recipe';
  const title = titleRaw.slice(0, 200);

  const apiLimit = Math.min(10, Math.max(1, maxResults + offset));
  const cacheKey = `search:v3:${normalizeTitleKey(title)}:l${apiLimit}:o${offset}`;

  const cached = await getRecipeCacheRow(PROVIDER, 'recipe_search', cacheKey);
  if (cached?.normalized_json && Array.isArray(cached.normalized_json)) {
    const all = cached.normalized_json as ExternalRecipe[];
    if (all.every(hasUsableRecipeShape)) {
      return all.slice(0, maxResults);
    }
    if (Array.isArray(cached.raw_json)) {
      const remapped = (cached.raw_json as Record<string, unknown>[]).map((r) =>
        rowToExternalRecipe(r)
      );
      if (remapped.some(hasUsableRecipeShape)) {
        await persistRecipeBodies(cached.raw_json as Record<string, unknown>[], remapped);
        try {
          await setRecipeCache(
            PROVIDER,
            'recipe_search',
            cacheKey,
            cached.raw_json,
            remapped,
            ttlDays(30)
          );
        } catch {
          /* optional */
        }
        return remapped.slice(0, maxResults);
      }
    }
  }

  const rawRows = await fetchRecipeJsonFromNetwork(title, apiKey, {
    limit: apiLimit,
    offset,
  });

  const mapped = rawRows.map((r) => rowToExternalRecipe(r));
  const out = mapped.slice(0, maxResults);

  if (rawRows.length && mapped.length) {
    await persistRecipeBodies(rawRows, mapped);
    try {
      await setRecipeCache(
        PROVIDER,
        'recipe_search',
        cacheKey,
        rawRows,
        mapped,
        ttlDays(30)
      );
    } catch {
      /* optional */
    }
  }

  return out;
}

export async function getRecipeById(id: string): Promise<ExternalRecipe | null> {
  const cached = await getRecipeCacheRow(PROVIDER, 'recipe_body', id);
  if (cached?.normalized_json && typeof cached.normalized_json === 'object') {
    const normalized = cached.normalized_json as ExternalRecipe;
    if (hasUsableRecipeShape(normalized)) {
      return normalized;
    }
    if (cached.raw_json && typeof cached.raw_json === 'object' && !Array.isArray(cached.raw_json)) {
      const remapped = rowToExternalRecipe(cached.raw_json as Record<string, unknown>);
      try {
        await setRecipeCache(
          PROVIDER,
          'recipe_body',
          id,
          cached.raw_json,
          remapped,
          ttlDays(90)
        );
      } catch {
        /* cache optional */
      }
      return remapped;
    }
  }
  return null;
}
