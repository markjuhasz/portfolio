import { sql } from '@/lib/db';
import { scoreDiscoverRecipe } from '@/lib/discover/filtering';

export type CachedMatchRow = {
  recipe_id: string;
  pantry_coverage: number | null;
  low_pantry_availability: boolean | null;
  availability_at_store: number | null;
  low_store_availability: boolean | null;
  pantry_matched_count: number | null;
  missing_ingredient_count: number | null;
  missing_ingredient_sample: string[] | null;
  score: number | null;
};

type CoverageRecipeLike = Record<string, unknown> & {
  id: string;
  pantry_coverage?: number;
  low_pantry_availability?: boolean;
  availability_at_store?: number;
  low_store_availability?: boolean;
  pantry_matched_count?: number;
  missing_ingredient_count?: number;
  missing_ingredient_sample?: string[];
};

export function storeScopeKey(storeId: string | null | undefined): string {
  return (storeId ?? '').trim();
}

export async function loadCachedPantryMatches(options: {
  userId: string;
  pantryVersion: number;
  storeKey: string;
  recipeIds: string[];
}): Promise<Map<string, CachedMatchRow>> {
  if (options.recipeIds.length === 0) return new Map();
  const rows = await sql`
    SELECT
      recipe_id,
      pantry_coverage,
      low_pantry_availability,
      availability_at_store,
      low_store_availability,
      pantry_matched_count,
      missing_ingredient_count,
      missing_ingredient_sample,
      score
    FROM public.user_recipe_match_cache
    WHERE user_id = ${options.userId}::uuid
      AND pantry_version = ${options.pantryVersion}
      AND store_key = ${options.storeKey}
      AND recipe_id = ANY(${options.recipeIds}::uuid[])
  `;
  const out = new Map<string, CachedMatchRow>();
  for (const row of rows as Array<Record<string, unknown>>) {
    const recipeId = String(row.recipe_id ?? '');
    if (!recipeId) continue;
    out.set(recipeId, {
      recipe_id: recipeId,
      pantry_coverage:
        typeof row.pantry_coverage === 'number' ? row.pantry_coverage : null,
      low_pantry_availability:
        typeof row.low_pantry_availability === 'boolean'
          ? row.low_pantry_availability
          : null,
      availability_at_store:
        typeof row.availability_at_store === 'number' ? row.availability_at_store : null,
      low_store_availability:
        typeof row.low_store_availability === 'boolean'
          ? row.low_store_availability
          : null,
      pantry_matched_count:
        typeof row.pantry_matched_count === 'number' ? row.pantry_matched_count : null,
      missing_ingredient_count:
        typeof row.missing_ingredient_count === 'number'
          ? row.missing_ingredient_count
          : null,
      missing_ingredient_sample: Array.isArray(row.missing_ingredient_sample)
        ? (row.missing_ingredient_sample as string[])
        : null,
      score: typeof row.score === 'number' ? row.score : null,
    });
  }
  return out;
}

export function applyCachedCoverage(
  recipe: CoverageRecipeLike,
  cached: CachedMatchRow
): CoverageRecipeLike {
  return {
    ...recipe,
    pantry_coverage: cached.pantry_coverage ?? undefined,
    low_pantry_availability: cached.low_pantry_availability ?? undefined,
    availability_at_store: cached.availability_at_store ?? undefined,
    low_store_availability: cached.low_store_availability ?? undefined,
    pantry_matched_count: cached.pantry_matched_count ?? undefined,
    missing_ingredient_count: cached.missing_ingredient_count ?? undefined,
    missing_ingredient_sample: cached.missing_ingredient_sample ?? undefined,
  };
}

export async function upsertPantryMatches(options: {
  userId: string;
  pantryVersion: number;
  storeKey: string;
  recipes: CoverageRecipeLike[];
  healthierFirst: boolean;
}): Promise<void> {
  if (options.recipes.length === 0) return;
  for (const recipe of options.recipes) {
    if (!recipe.id) continue;
    const score = scoreDiscoverRecipe(recipe, {
      healthierFirst: options.healthierFirst,
    });
    await sql`
      INSERT INTO public.user_recipe_match_cache (
        user_id,
        recipe_id,
        store_key,
        pantry_version,
        pantry_coverage,
        low_pantry_availability,
        availability_at_store,
        low_store_availability,
        pantry_matched_count,
        missing_ingredient_count,
        missing_ingredient_sample,
        score,
        computed_at
      )
      VALUES (
        ${options.userId}::uuid,
        ${recipe.id}::uuid,
        ${options.storeKey},
        ${options.pantryVersion},
        ${recipe.pantry_coverage ?? null},
        ${recipe.low_pantry_availability ?? null},
        ${recipe.availability_at_store ?? null},
        ${recipe.low_store_availability ?? null},
        ${recipe.pantry_matched_count ?? null},
        ${recipe.missing_ingredient_count ?? null},
        ${JSON.stringify(recipe.missing_ingredient_sample ?? null)}::jsonb,
        ${score},
        NOW()
      )
      ON CONFLICT (user_id, recipe_id, store_key)
      DO UPDATE SET
        pantry_version = EXCLUDED.pantry_version,
        pantry_coverage = EXCLUDED.pantry_coverage,
        low_pantry_availability = EXCLUDED.low_pantry_availability,
        availability_at_store = EXCLUDED.availability_at_store,
        low_store_availability = EXCLUDED.low_store_availability,
        pantry_matched_count = EXCLUDED.pantry_matched_count,
        missing_ingredient_count = EXCLUDED.missing_ingredient_count,
        missing_ingredient_sample = EXCLUDED.missing_ingredient_sample,
        score = EXCLUDED.score,
        computed_at = NOW()
    `;
  }
}
