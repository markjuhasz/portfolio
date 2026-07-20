import { sql } from '@/lib/db';
import { ingredientsMeetDiscoveryQuality, processedRecipeMeetsDiscoveryQuality } from '@/lib/discover/quality';
import type { ExternalRecipe } from '@/lib/types/external-recipe';
import type {
  Ingredient,
  Instructions,
  Nutrition,
  RecipeData,
  ProcessedRecipeInput,
} from '@/lib/types/recipe';

const EMPTY_INSTRUCTIONS: Instructions = {
  detailed: [],
  shortened: [],
};

const EMPTY_NUTRITION: Nutrition = {
  perServing: { calories: 0, protein: 0, carbs: 0, fat: 0 },
};

export type ExternalRecipeFacetRow = {
  id: string;
  source: string;
  source_id: string;
  title: string;
  description: string | null;
  cuisine: string | null;
  category: string | null;
  prep_time: number | null;
  cook_time: number | null;
  base_servings: number | null;
  difficulty: string | null;
  ingredients_json: Ingredient[] | unknown;
  image_url: string | null;
  source_url: string | null;
  created_at: string;
  updated_at: string;
};

function recipeDataFromFacet(row: ExternalRecipeFacetRow): RecipeData {
  const ingredients = Array.isArray(row.ingredients_json)
    ? (row.ingredients_json as Ingredient[])
    : [];
  return {
    ingredients,
    instructions: EMPTY_INSTRUCTIONS,
    nutrition: EMPTY_NUTRITION,
  };
}

/** Card/list shape aligned with discover external rows */
export function facetRowToDiscoverRecipe(row: ExternalRecipeFacetRow): Record<string, unknown> {
  const now = new Date().toISOString();
  const rd = recipeDataFromFacet(row);
  return {
    id: `external-${row.source}-${row.source_id}`,
    user_id: null,
    title: row.title,
    description: row.description,
    image_url: row.image_url,
    source_url: row.source_url,
    base_servings: row.base_servings ?? 4,
    prep_time: row.prep_time,
    cook_time: row.cook_time,
    difficulty: row.difficulty,
    cuisine: row.cuisine,
    category: row.category,
    recipe_data: rd,
    created_at: row.created_at ?? now,
    updated_at: row.updated_at ?? now,
    provider: row.source,
    externalProvider: row.source,
    isExternal: true,
    facetBacked: true,
  };
}

/**
 * Prefer DB-backed facets for discover when available (reduces reliance on
 * repeat provider metadata for the same external id).
 */
export async function fetchRandomFacets(options: {
  limit: number;
  cuisine?: string | null;
}): Promise<ExternalRecipeFacetRow[]> {
  return fetchFacetsForDiscover({
    limit: options.limit,
    cuisine: options.cuisine ?? undefined,
  });
}

export type FetchFacetsForDiscoverOptions = {
  limit: number;
  cuisine?: string | null;
  maxPrepTime?: number | null;
  /** Composite keys `source:source_id` to exclude */
  excludedKeys?: string[];
};

/**
 * Random facet rows for browse/discover, with optional filters and exclusions
 * (reduces duplicates on "load more" and respects prep time).
 */
export async function fetchFacetsForDiscover(
  options: FetchFacetsForDiscoverOptions
): Promise<ExternalRecipeFacetRow[]> {
  const lim = Math.max(0, Math.min(options.limit, 100));
  if (lim === 0) return [];

  const cuisine = options.cuisine?.trim();
  const maxPrep = options.maxPrepTime;
  const excluded = options.excludedKeys?.filter(Boolean) ?? [];

  try {
    if (cuisine && maxPrep != null && excluded.length > 0) {
      const pattern = `%${cuisine}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE cuisine ILIKE ${pattern}
          AND prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
          AND (source || ':' || source_id) <> ALL(${excluded}::text[])
        ORDER BY random()
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (cuisine && maxPrep != null) {
      const pattern = `%${cuisine}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE cuisine ILIKE ${pattern}
          AND prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
        ORDER BY random()
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (cuisine && excluded.length > 0) {
      const pattern = `%${cuisine}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE cuisine ILIKE ${pattern}
          AND (source || ':' || source_id) <> ALL(${excluded}::text[])
        ORDER BY random()
        LIMIT ${lim}
      `;
      if (rows?.length) return rows as ExternalRecipeFacetRow[];
    }
    if (cuisine) {
      const pattern = `%${cuisine}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE cuisine ILIKE ${pattern}
        ORDER BY random()
        LIMIT ${lim}
      `;
      if (rows?.length) return rows as ExternalRecipeFacetRow[];
    }
    if (maxPrep != null && excluded.length > 0) {
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
          AND (source || ':' || source_id) <> ALL(${excluded}::text[])
        ORDER BY random()
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (maxPrep != null) {
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
        ORDER BY random()
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (excluded.length > 0) {
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE (source || ':' || source_id) <> ALL(${excluded}::text[])
        ORDER BY random()
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }

    const rows = await sql`
      SELECT *
      FROM public.external_recipe_facets
      ORDER BY random()
      LIMIT ${lim}
    `;
    return (rows || []) as ExternalRecipeFacetRow[];
  } catch (e) {
    console.error('fetchFacetsForDiscover:', e);
    return [];
  }
}

export type SearchFacetsOptions = {
  query: string;
  cuisine?: string | null;
  maxPrepTime?: number | null;
  offset: number;
  limit: number;
};

export async function countFacetsMatchingSearch(
  options: Pick<SearchFacetsOptions, 'query' | 'cuisine' | 'maxPrepTime'>
): Promise<number> {
  const q = options.query.trim();
  const cuisine = options.cuisine?.trim();
  const maxPrep = options.maxPrepTime;

  try {
    if (q && cuisine && maxPrep != null) {
      const pattern = `%${q}%`;
      const cpat = `%${cuisine}%`;
      const rows = await sql`
        SELECT COUNT(*)::int AS c
        FROM public.external_recipe_facets
        WHERE (
            title ILIKE ${pattern}
            OR description ILIKE ${pattern}
            OR cuisine ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
          AND cuisine ILIKE ${cpat}
          AND prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
      `;
      return Number((rows?.[0] as { c?: number })?.c ?? 0);
    }
    if (q && cuisine) {
      const pattern = `%${q}%`;
      const cpat = `%${cuisine}%`;
      const rows = await sql`
        SELECT COUNT(*)::int AS c
        FROM public.external_recipe_facets
        WHERE (
            title ILIKE ${pattern}
            OR description ILIKE ${pattern}
            OR cuisine ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
          AND cuisine ILIKE ${cpat}
      `;
      return Number((rows?.[0] as { c?: number })?.c ?? 0);
    }
    if (q && maxPrep != null) {
      const pattern = `%${q}%`;
      const rows = await sql`
        SELECT COUNT(*)::int AS c
        FROM public.external_recipe_facets
        WHERE (
            title ILIKE ${pattern}
            OR description ILIKE ${pattern}
            OR cuisine ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
          AND prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
      `;
      return Number((rows?.[0] as { c?: number })?.c ?? 0);
    }
    if (q) {
      const pattern = `%${q}%`;
      const rows = await sql`
        SELECT COUNT(*)::int AS c
        FROM public.external_recipe_facets
        WHERE (
            title ILIKE ${pattern}
            OR description ILIKE ${pattern}
            OR cuisine ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
      `;
      return Number((rows?.[0] as { c?: number })?.c ?? 0);
    }
    if (cuisine && maxPrep != null) {
      const cpat = `%${cuisine}%`;
      const rows = await sql`
        SELECT COUNT(*)::int AS c
        FROM public.external_recipe_facets
        WHERE cuisine ILIKE ${cpat}
          AND prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
      `;
      return Number((rows?.[0] as { c?: number })?.c ?? 0);
    }
    if (cuisine) {
      const cpat = `%${cuisine}%`;
      const rows = await sql`
        SELECT COUNT(*)::int AS c
        FROM public.external_recipe_facets
        WHERE cuisine ILIKE ${cpat}
      `;
      return Number((rows?.[0] as { c?: number })?.c ?? 0);
    }
    if (maxPrep != null) {
      const rows = await sql`
        SELECT COUNT(*)::int AS c
        FROM public.external_recipe_facets
        WHERE prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
      `;
      return Number((rows?.[0] as { c?: number })?.c ?? 0);
    }
    return 0;
  } catch (e) {
    console.error('countFacetsMatchingSearch:', e);
    return 0;
  }
}

export async function searchFacetsMatchingQuery(
  options: SearchFacetsOptions
): Promise<ExternalRecipeFacetRow[]> {
  const lim = Math.max(0, Math.min(options.limit, 100));
  const off = Math.max(0, options.offset);
  if (lim === 0) return [];

  const q = options.query.trim();
  const cuisine = options.cuisine?.trim();
  const maxPrep = options.maxPrepTime;

  try {
    if (q && cuisine && maxPrep != null) {
      const pattern = `%${q}%`;
      const cpat = `%${cuisine}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE (
            title ILIKE ${pattern}
            OR description ILIKE ${pattern}
            OR cuisine ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
          AND cuisine ILIKE ${cpat}
          AND prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
        ORDER BY updated_at DESC
        OFFSET ${off}
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (q && cuisine) {
      const pattern = `%${q}%`;
      const cpat = `%${cuisine}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE (
            title ILIKE ${pattern}
            OR description ILIKE ${pattern}
            OR cuisine ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
          AND cuisine ILIKE ${cpat}
        ORDER BY updated_at DESC
        OFFSET ${off}
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (q && maxPrep != null) {
      const pattern = `%${q}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE (
            title ILIKE ${pattern}
            OR description ILIKE ${pattern}
            OR cuisine ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
          AND prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
        ORDER BY updated_at DESC
        OFFSET ${off}
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (q) {
      const pattern = `%${q}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE (
            title ILIKE ${pattern}
            OR description ILIKE ${pattern}
            OR cuisine ILIKE ${pattern}
            OR category ILIKE ${pattern}
          )
        ORDER BY updated_at DESC
        OFFSET ${off}
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (cuisine && maxPrep != null) {
      const cpat = `%${cuisine}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE cuisine ILIKE ${cpat}
          AND prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
        ORDER BY updated_at DESC
        OFFSET ${off}
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (cuisine) {
      const cpat = `%${cuisine}%`;
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE cuisine ILIKE ${cpat}
        ORDER BY updated_at DESC
        OFFSET ${off}
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    if (maxPrep != null) {
      const rows = await sql`
        SELECT *
        FROM public.external_recipe_facets
        WHERE prep_time IS NOT NULL
          AND prep_time <= ${maxPrep}
        ORDER BY updated_at DESC
        OFFSET ${off}
        LIMIT ${lim}
      `;
      return (rows || []) as ExternalRecipeFacetRow[];
    }
    return [];
  } catch (e) {
    console.error('searchFacetsMatchingQuery:', e);
    return [];
  }
}

/** Upsert facet from transformed recipe (no Groq). */
export async function upsertExternalRecipeFacet(input: {
  external: ExternalRecipe;
  processed: ProcessedRecipeInput;
}): Promise<void> {
  const { external, processed } = input;
  if (!processedRecipeMeetsDiscoveryQuality(processed)) return;
  const source = external.provider;
  const sourceId = String(external.id);
  const ingredientsJson = JSON.stringify(processed.ingredients);

  try {
    await sql`
      INSERT INTO public.external_recipe_facets (
        source,
        source_id,
        title,
        description,
        cuisine,
        category,
        prep_time,
        cook_time,
        base_servings,
        difficulty,
        ingredients_json,
        image_url,
        source_url,
        updated_at
      )
      VALUES (
        ${source},
        ${sourceId},
        ${processed.title},
        ${processed.description || null},
        ${processed.cuisine || null},
        ${processed.category || null},
        ${processed.prepTime},
        ${processed.cookTime},
        ${processed.baseServings},
        ${processed.difficulty},
        ${ingredientsJson}::jsonb,
        ${external.image || null},
        ${external.sourceUrl || null},
        NOW()
      )
      ON CONFLICT (source, source_id) DO UPDATE SET
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        cuisine = EXCLUDED.cuisine,
        category = EXCLUDED.category,
        prep_time = EXCLUDED.prep_time,
        cook_time = EXCLUDED.cook_time,
        base_servings = EXCLUDED.base_servings,
        difficulty = EXCLUDED.difficulty,
        ingredients_json = EXCLUDED.ingredients_json,
        image_url = COALESCE(EXCLUDED.image_url, public.external_recipe_facets.image_url),
        source_url = COALESCE(EXCLUDED.source_url, public.external_recipe_facets.source_url),
        updated_at = NOW()
    `;
  } catch (e) {
    console.error('upsertExternalRecipeFacet:', e);
  }
}

export async function upsertFacetsFromExternalBatch(
  externals: ExternalRecipe[],
  transformed: ProcessedRecipeInput[]
): Promise<void> {
  for (let i = 0; i < externals.length; i++) {
    const external = externals[i];
    const processed = transformed[i];
    if (!external || !processed) continue;
    if (!processedRecipeMeetsDiscoveryQuality(processed)) continue;
    await upsertExternalRecipeFacet({ external, processed });
  }
}

export function facetRowHasDiscoveryQuality(row: ExternalRecipeFacetRow): boolean {
  const ingredients = Array.isArray(row.ingredients_json)
    ? (row.ingredients_json as Ingredient[])
    : [];
  return ingredientsMeetDiscoveryQuality(ingredients);
}

