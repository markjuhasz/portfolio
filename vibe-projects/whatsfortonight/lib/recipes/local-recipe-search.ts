import { sql } from '@/lib/db';
import {
  DEFAULT_PRIMARY_CORPUS_SOURCES,
  type PrimaryCorpusSource,
} from '@/lib/recipes/corpus-scope';

export type LocalRecipeSearchFilters = {
  query: string;
  cuisine?: string;
  maxPrepTime?: number;
  includeWider?: boolean;
  sourceScopes?: PrimaryCorpusSource[];
};

export async function countMatchingLocalRecipes(
  f: LocalRecipeSearchFilters
): Promise<number> {
  const q = f.query.trim();
  const pattern = `%${q}%`;
  const cuisine = f.cuisine?.trim() || null;
  const maxP = f.maxPrepTime ?? null;
  const includeWider = Boolean(f.includeWider);
  const selectedSources =
    f.sourceScopes?.length ? [...new Set(f.sourceScopes)] : [...DEFAULT_PRIMARY_CORPUS_SOURCES];

  try {
    const rows = await sql`
      SELECT COUNT(*)::int AS c
      FROM public.recipes
      WHERE (
        ${includeWider}::boolean
        OR (recipe_data->>'_wftCorpusSource') = ANY(${selectedSources}::text[])
      )
        AND (
          ${q} = ''
          OR title ILIKE ${pattern}
          OR description ILIKE ${pattern}
          OR cuisine ILIKE ${pattern}
          OR category ILIKE ${pattern}
        )
        AND (${cuisine}::text IS NULL OR cuisine = ${cuisine})
        AND (${maxP}::int IS NULL OR prep_time <= ${maxP})
    `;
    return Number((rows?.[0] as { c?: number })?.c ?? 0);
  } catch (e) {
    console.error('countMatchingLocalRecipes:', e);
    return 0;
  }
}

export async function fetchMatchingLocalRecipesPage(
  f: LocalRecipeSearchFilters & { offset: number; limit: number }
): Promise<Record<string, unknown>[]> {
  const q = f.query.trim();
  const pattern = `%${q}%`;
  const cuisine = f.cuisine?.trim() || null;
  const maxP = f.maxPrepTime ?? null;
  const off = Math.max(0, f.offset);
  const lim = Math.max(0, f.limit);
  const includeWider = Boolean(f.includeWider);
  const selectedSources =
    f.sourceScopes?.length ? [...new Set(f.sourceScopes)] : [...DEFAULT_PRIMARY_CORPUS_SOURCES];

  try {
    return (await sql`
      SELECT *
      FROM public.recipes
      WHERE (
        ${includeWider}::boolean
        OR (recipe_data->>'_wftCorpusSource') = ANY(${selectedSources}::text[])
      )
        AND (
          ${q} = ''
          OR title ILIKE ${pattern}
          OR description ILIKE ${pattern}
          OR cuisine ILIKE ${pattern}
          OR category ILIKE ${pattern}
        )
        AND (${cuisine}::text IS NULL OR cuisine = ${cuisine})
        AND (${maxP}::int IS NULL OR prep_time <= ${maxP})
      ORDER BY created_at DESC
      OFFSET ${off}
      LIMIT ${lim}
    `) as Record<string, unknown>[];
  } catch (e) {
    console.error('fetchMatchingLocalRecipesPage:', e);
    return [];
  }
}
