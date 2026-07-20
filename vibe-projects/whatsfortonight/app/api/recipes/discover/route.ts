import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import {
  recipeMatchesDiscoverFilters,
  scoreDiscoverRecipe,
  sortDiscoverRecipes,
} from '@/lib/discover/filtering';
import { totalRecipeMinutes } from '@/lib/discover/signals';
import { searchExternalRecipes } from '@/lib/recipes/external-apis';
import { transformExternalRecipes } from '@/lib/recipes/api-transformers';
import {
  parseDiscoverFilterOptions,
  parseMealKcalTarget,
} from '@/lib/discover/request-filters';
import { getUserPreferences } from '@/lib/preferences';
import { getSessionUser } from '@/lib/auth/session';
import { enrichRecipeRowsWithCoverage } from '@/lib/matching/enrich-recipes-api';
import { getUserPantryVersion } from '@/lib/discover/pantry-version';
import {
  applyCachedCoverage,
  loadCachedPantryMatches,
  storeScopeKey,
  upsertPantryMatches,
} from '@/lib/discover/pantry-match-cache';
import {
  type ExternalRecipeFacetRow,
  facetRowHasDiscoveryQuality,
  facetRowToDiscoverRecipe,
  fetchFacetsForDiscover,
  upsertFacetsFromExternalBatch,
} from '@/lib/recipes/external-facets';
import { processedRecipeMeetsDiscoveryQuality } from '@/lib/discover/quality';
import {
  parseExcludeIdsParam,
  rawExcludeIdList,
} from '@/lib/discover/parse-exclude-ids';
import {
  DEFAULT_PRIMARY_CORPUS_SOURCES,
  parsePrimarySourceSelections,
  parseRecipeSourceScope,
} from '@/lib/recipes/corpus-scope';
import { isDatabaseRecipeId } from '@/lib/recipes/recipe-id';

const DISCOVER_LIMIT_MAX = 48;
const DISCOVER_LIMIT_MIN = 1;
const GLOBAL_COVERAGE_SORT_MAX = 1200;

function recipeMatchesSelectedSources(
  recipe: Record<string, unknown>,
  selectedSources: string[],
  includeWider: boolean
): boolean {
  if (includeWider) return true;
  const sourceTag = (
    recipe.recipe_data as
      | { _wftCorpusSource?: string | null; tags?: Array<string | null> }
      | null
      | undefined
  )?._wftCorpusSource;
  if (sourceTag && selectedSources.includes(sourceTag)) return true;
  const firstTag = (
    recipe.recipe_data as { tags?: Array<string | null> } | null | undefined
  )?.tags?.[0];
  return Boolean(firstTag && selectedSources.includes(firstTag));
}

function clampDiscoverLimit(raw: number | null): number {
  if (raw == null || Number.isNaN(raw)) return 24;
  return Math.min(DISCOVER_LIMIT_MAX, Math.max(DISCOVER_LIMIT_MIN, raw));
}

function parseSortKey(
  value: string | null
): 'best-match' | 'pantry-match' | 'healthiest' | 'fastest' | 'available-in-store' {
  if (
    value === 'pantry-match' ||
    value === 'healthiest' ||
    value === 'fastest' ||
    value === 'available-in-store'
  ) {
    return value;
  }
  return 'pantry-match';
}

async function fetchLocalDiscoverCoverageCandidates(options: {
  cuisine?: string;
  maxPrepTime?: number;
  difficulty?: string;
  mealType?: string;
  excludedUuids: string[];
  limit: number;
  sourceScopes: string[];
  includeWider: boolean;
}): Promise<Record<string, unknown>[]> {
  const cuisine = options.cuisine?.trim() || null;
  const cuisinePattern = cuisine ? `%${cuisine}%` : null;
  const maxPrepTime = options.maxPrepTime ?? null;
  const difficulty = options.difficulty?.trim() || null;
  const mealType = options.mealType?.trim() || null;
  const mealTypePattern = mealType ? `%${mealType}%` : null;
  const lim = Math.max(1, Math.min(GLOBAL_COVERAGE_SORT_MAX, options.limit));
  const selectedSources = options.sourceScopes.length
    ? options.sourceScopes
    : [...DEFAULT_PRIMARY_CORPUS_SOURCES];

  if (options.excludedUuids.length > 0) {
    return (await sql`
      SELECT * FROM public.recipes
      WHERE id <> ALL(${options.excludedUuids}::uuid[])
        AND (${options.includeWider}::boolean OR (
          (recipe_data->>'_wftCorpusSource') = ANY(${selectedSources}::text[])
        ))
        AND (${cuisine}::text IS NULL OR cuisine ILIKE ${cuisinePattern})
        AND (${maxPrepTime}::int IS NULL OR prep_time IS NULL OR prep_time <= ${maxPrepTime})
        AND (${difficulty}::text IS NULL OR difficulty = ${difficulty})
        AND (${mealType}::text IS NULL OR category ILIKE ${mealTypePattern})
      LIMIT ${lim}
    `) as Record<string, unknown>[];
  }

  return (await sql`
    SELECT * FROM public.recipes
    WHERE (${options.includeWider}::boolean OR (
      (recipe_data->>'_wftCorpusSource') = ANY(${selectedSources}::text[])
    ))
      AND (${cuisine}::text IS NULL OR cuisine ILIKE ${cuisinePattern})
      AND (${maxPrepTime}::int IS NULL OR prep_time IS NULL OR prep_time <= ${maxPrepTime})
      AND (${difficulty}::text IS NULL OR difficulty = ${difficulty})
      AND (${mealType}::text IS NULL OR category ILIKE ${mealTypePattern})
    LIMIT ${lim}
  `) as Record<string, unknown>[];
}

function ingredientTermFiltered(
  recipes: Record<string, unknown>[],
  includeIngredients?: string[],
  excludeIngredients?: string[]
): Record<string, unknown>[] {
  const include = (includeIngredients ?? []).map((term) => term.toLowerCase());
  const exclude = (excludeIngredients ?? []).map((term) => term.toLowerCase());
  if (include.length === 0 && exclude.length === 0) return recipes;

  return recipes.filter((recipe) => {
    const rawIngredients = (
      recipe.recipe_data as { ingredients?: Array<string | { name?: string | null }> } | null | undefined
    )?.ingredients;
    const names = Array.isArray(rawIngredients)
      ? rawIngredients
          .map((item) => {
            if (typeof item === 'string') return item;
            if (item && typeof item === 'object') return item.name ?? '';
            return '';
          })
          .map((name) => name.trim().toLowerCase())
          .filter(Boolean)
      : [];
    if (include.length > 0 && !include.every((term) => names.some((name) => name.includes(term)))) {
      return false;
    }
    if (exclude.length > 0 && exclude.some((term) => names.some((name) => name.includes(term)))) {
      return false;
    }
    return true;
  });
}

async function fetchFacetDiscoverCoverageCandidates(options: {
  cuisine?: string;
  maxPrepTime?: number;
  difficulty?: string;
  mealType?: string;
  excludedFacetKeys: string[];
  limit: number;
}): Promise<ExternalRecipeFacetRow[]> {
  const cuisine = options.cuisine?.trim() || null;
  const cuisinePattern = cuisine ? `%${cuisine}%` : null;
  const maxPrepTime = options.maxPrepTime ?? null;
  const difficulty = options.difficulty?.trim() || null;
  const mealType = options.mealType?.trim() || null;
  const mealTypePattern = mealType ? `%${mealType}%` : null;
  const lim = Math.max(1, Math.min(GLOBAL_COVERAGE_SORT_MAX, options.limit));

  if (options.excludedFacetKeys.length > 0) {
    const rows = await sql`
      SELECT * FROM public.external_recipe_facets
      WHERE (source || ':' || source_id) <> ALL(${options.excludedFacetKeys}::text[])
        AND (${cuisine}::text IS NULL OR cuisine ILIKE ${cuisinePattern})
        AND (${maxPrepTime}::int IS NULL OR (prep_time IS NOT NULL AND prep_time <= ${maxPrepTime}))
        AND (${difficulty}::text IS NULL OR difficulty = ${difficulty})
        AND (${mealType}::text IS NULL OR category ILIKE ${mealTypePattern})
      LIMIT ${lim}
    `;
    return rows as ExternalRecipeFacetRow[];
  }

  const rows = await sql`
    SELECT * FROM public.external_recipe_facets
    WHERE (${cuisine}::text IS NULL OR cuisine ILIKE ${cuisinePattern})
      AND (${maxPrepTime}::int IS NULL OR (prep_time IS NOT NULL AND prep_time <= ${maxPrepTime}))
      AND (${difficulty}::text IS NULL OR difficulty = ${difficulty})
      AND (${mealType}::text IS NULL OR category ILIKE ${mealTypePattern})
    LIMIT ${lim}
  `;
  return rows as ExternalRecipeFacetRow[];
}

async function countLocalDiscoverCandidates(options: {
  cuisine?: string;
  maxPrepTime?: number;
  difficulty?: string;
  mealType?: string;
  sourceScopes: string[];
  includeWider: boolean;
}): Promise<number> {
  const cuisine = options.cuisine?.trim() || null;
  const cuisinePattern = cuisine ? `%${cuisine}%` : null;
  const maxPrepTime = options.maxPrepTime ?? null;
  const difficulty = options.difficulty?.trim() || null;
  const mealType = options.mealType?.trim() || null;
  const mealTypePattern = mealType ? `%${mealType}%` : null;
  const selectedSources = options.sourceScopes.length
    ? options.sourceScopes
    : [...DEFAULT_PRIMARY_CORPUS_SOURCES];

  try {
    const rows = await sql`
      SELECT COUNT(*)::int AS c
      FROM public.recipes
      WHERE (${options.includeWider}::boolean OR (
        (recipe_data->>'_wftCorpusSource') = ANY(${selectedSources}::text[])
      ))
        AND (${cuisine}::text IS NULL OR cuisine ILIKE ${cuisinePattern})
        AND (${maxPrepTime}::int IS NULL OR prep_time IS NULL OR prep_time <= ${maxPrepTime})
        AND (${difficulty}::text IS NULL OR difficulty = ${difficulty})
        AND (${mealType}::text IS NULL OR category ILIKE ${mealTypePattern})
    `;
    return Number((rows?.[0] as { c?: number })?.c ?? 0);
  } catch (error) {
    console.error('countLocalDiscoverCandidates:', error);
    return 0;
  }
}

async function countFacetDiscoverCandidates(options: {
  cuisine?: string;
  maxPrepTime?: number;
  difficulty?: string;
  mealType?: string;
}): Promise<number> {
  const cuisine = options.cuisine?.trim() || null;
  const cuisinePattern = cuisine ? `%${cuisine}%` : null;
  const maxPrepTime = options.maxPrepTime ?? null;
  const difficulty = options.difficulty?.trim() || null;
  const mealType = options.mealType?.trim() || null;
  const mealTypePattern = mealType ? `%${mealType}%` : null;

  try {
    const rows = await sql`
      SELECT COUNT(*)::int AS c
      FROM public.external_recipe_facets
      WHERE (${cuisine}::text IS NULL OR cuisine ILIKE ${cuisinePattern})
        AND (${maxPrepTime}::int IS NULL OR (prep_time IS NOT NULL AND prep_time <= ${maxPrepTime}))
        AND (${difficulty}::text IS NULL OR difficulty = ${difficulty})
        AND (${mealType}::text IS NULL OR category ILIKE ${mealTypePattern})
    `;
    return Number((rows?.[0] as { c?: number })?.c ?? 0);
  } catch (error) {
    console.error('countFacetDiscoverCandidates:', error);
    return 0;
  }
}

export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  const stageMs: Record<string, number> = {};
  let cacheHits = 0;
  let cacheMisses = 0;
  try {
    const user = await getSessionUser();

    const { searchParams } = new URL(request.url);
    const limit = clampDiscoverLimit(
      searchParams.get('limit') ? parseInt(searchParams.get('limit')!, 10) : 24
    );
    const discoverFilters = parseDiscoverFilterOptions(searchParams);
    const cuisine = discoverFilters.cuisine;
    const diet = searchParams.get('diet')?.trim() || undefined;
    const maxPrepTime = discoverFilters.maxPrepTime;
    const sortKey = parseSortKey(searchParams.get('sort'));
    const isGlobalSort = true;
    const sourceScope = parseRecipeSourceScope(
      searchParams.get('sourceScope') ?? searchParams.get('source')
    );
    const sourceScopes = parsePrimarySourceSelections(
      searchParams.get('sourceScopes') ??
        (sourceScope === 'bbc-goodfood' ||
        sourceScope === 'epicurious-13k' ||
        sourceScope === 'streetkitchen'
          ? sourceScope
          : null)
    );
    const includeWider = sourceScope === 'all';
    const allowLocal = true;
    const allowApi = false;
    const storeIdParam = (searchParams.get('store_id') || '').trim();
    const excludeRaw = searchParams.get('exclude_ids');
    const parsedExclude = parseExcludeIdsParam(excludeRaw);
    const mealKcalTarget = parseMealKcalTarget(searchParams);
    const pantryVersion = user?.id ? await getUserPantryVersion(user.id) : 0;
    const cacheStoreKey = storeScopeKey(storeIdParam || null);
    const hasAnyDiscoverFilters =
      Boolean(discoverFilters.cuisine?.trim()) ||
      discoverFilters.maxPrepTime != null ||
      Boolean(discoverFilters.difficulty?.trim()) ||
      Boolean(discoverFilters.mealType?.trim()) ||
      discoverFilters.maxCalories != null ||
      discoverFilters.minProtein != null ||
      discoverFilters.minPantryCoverage != null ||
      discoverFilters.storeMatchOnly ||
      discoverFilters.storeMatchMin != null ||
      discoverFilters.highProtein ||
      discoverFilters.lowerSugar ||
      discoverFilters.healthierFirst ||
      (discoverFilters.includeIngredients?.length ?? 0) > 0 ||
      (discoverFilters.excludeIngredients?.length ?? 0) > 0 ||
      Object.values(discoverFilters.dietary || {}).some(Boolean) ||
      Boolean(diet?.trim());
    const hasPostEnrichmentFilters =
      discoverFilters.maxCalories != null ||
      discoverFilters.minProtein != null ||
      discoverFilters.minPantryCoverage != null ||
      discoverFilters.storeMatchOnly ||
      discoverFilters.storeMatchMin != null ||
      discoverFilters.highProtein ||
      discoverFilters.lowerSugar ||
      (discoverFilters.includeIngredients?.length ?? 0) > 0 ||
      (discoverFilters.excludeIngredients?.length ?? 0) > 0 ||
      Object.values(discoverFilters.dietary || {}).some(Boolean);

    let corpusTotal = 0;
    if (!hasPostEnrichmentFilters) {
      const localCount = allowLocal
        ? await countLocalDiscoverCandidates({
            cuisine: discoverFilters.cuisine,
            maxPrepTime: discoverFilters.maxPrepTime,
            difficulty: discoverFilters.difficulty,
            mealType: discoverFilters.mealType,
            sourceScopes,
            includeWider,
          })
        : 0;
      corpusTotal = localCount;
    }

    const results: Record<string, unknown>[] = [];
    const excludeIdSet = new Set<string>(rawExcludeIdList(excludeRaw));
    const fetchLimit = Math.min(96, Math.max(limit * 3, 36));

    const localCap = allowApi
      ? Math.min(20, Math.max(8, Math.ceil(fetchLimit / 3)))
      : fetchLimit;
    const localCandidateLimit = Math.min(
      GLOBAL_COVERAGE_SORT_MAX,
      sortKey === 'pantry-match'
        ? Math.max(limit * 25, 1500)
        : Math.max(limit * 10, (discoverFilters.includeIngredients?.length ?? 0) > 0 ? 320 : 240)
    );
    const localPoolSize = Math.min(96, Math.max(fetchLimit * 2, 36));

    let localRecipes: Record<string, unknown>[] = [];
    if (allowLocal) {
      const localFetchStartedAt = Date.now();
      try {
        if (isGlobalSort) {
          localRecipes = await fetchLocalDiscoverCoverageCandidates({
            cuisine: discoverFilters.cuisine,
            maxPrepTime: discoverFilters.maxPrepTime,
            difficulty: discoverFilters.difficulty,
            mealType: discoverFilters.mealType,
            excludedUuids: parsedExclude.localUuids,
            limit: localCandidateLimit,
            sourceScopes,
            includeWider,
          });
        } else {
        const hasPrep = maxPrepTime != null && !Number.isNaN(maxPrepTime);
        const hasCuisine = Boolean(cuisine);
        const ex = parsedExclude.localUuids;

      if (hasCuisine && hasPrep && ex.length > 0) {
        const cpat = `%${cuisine}%`;
        localRecipes = (await sql`
          SELECT * FROM public.recipes
          WHERE id <> ALL(${ex}::uuid[])
            AND cuisine ILIKE ${cpat}
            AND (prep_time IS NULL OR prep_time <= ${maxPrepTime!})
          ORDER BY random()
          LIMIT ${localPoolSize}
        `) as Record<string, unknown>[];
      } else if (hasCuisine && hasPrep) {
        const cpat = `%${cuisine}%`;
        localRecipes = (await sql`
          SELECT * FROM public.recipes
          WHERE cuisine ILIKE ${cpat}
            AND (prep_time IS NULL OR prep_time <= ${maxPrepTime!})
          ORDER BY random()
          LIMIT ${localPoolSize}
        `) as Record<string, unknown>[];
      } else if (hasCuisine && ex.length > 0) {
        const cpat = `%${cuisine}%`;
        localRecipes = (await sql`
          SELECT * FROM public.recipes
          WHERE id <> ALL(${ex}::uuid[])
            AND cuisine ILIKE ${cpat}
          ORDER BY random()
          LIMIT ${localPoolSize}
        `) as Record<string, unknown>[];
      } else if (hasCuisine) {
        const cpat = `%${cuisine}%`;
        localRecipes = (await sql`
          SELECT * FROM public.recipes
          WHERE cuisine ILIKE ${cpat}
          ORDER BY random()
          LIMIT ${localPoolSize}
        `) as Record<string, unknown>[];
      } else if (hasPrep && ex.length > 0) {
        localRecipes = (await sql`
          SELECT * FROM public.recipes
          WHERE id <> ALL(${ex}::uuid[])
            AND (prep_time IS NULL OR prep_time <= ${maxPrepTime!})
          ORDER BY random()
          LIMIT ${localPoolSize}
        `) as Record<string, unknown>[];
      } else if (hasPrep) {
        localRecipes = (await sql`
          SELECT * FROM public.recipes
          WHERE prep_time IS NULL OR prep_time <= ${maxPrepTime!}
          ORDER BY random()
          LIMIT ${localPoolSize}
        `) as Record<string, unknown>[];
      } else if (ex.length > 0) {
        localRecipes = (await sql`
          SELECT * FROM public.recipes
          WHERE id <> ALL(${ex}::uuid[])
          ORDER BY random()
          LIMIT ${localPoolSize}
        `) as Record<string, unknown>[];
      } else {
        localRecipes = (await sql`
          SELECT * FROM public.recipes
          ORDER BY random()
          LIMIT ${localPoolSize}
        `) as Record<string, unknown>[];
      }
      }
      } catch (e) {
        console.error('Discover: local recipes query failed:', e);
      }
      stageMs.local_fetch = Date.now() - localFetchStartedAt;
    }

    if (localRecipes?.length) {
      const sourceFilteredLocalRecipes = localRecipes.filter((recipe) =>
        recipeMatchesSelectedSources(recipe, sourceScopes, includeWider)
      );
      const picked = ingredientTermFiltered(
        sourceFilteredLocalRecipes.filter((r) => {
          const id = String((r as { id: string }).id);
          return !excludeIdSet.has(id);
        }),
        discoverFilters.includeIngredients,
        discoverFilters.excludeIngredients
      )
        .slice(0, isGlobalSort ? sourceFilteredLocalRecipes.length : localCap);

      const userIds = [
        ...new Set(
          picked.map((r) => (r as { user_id: string | null }).user_id).filter(Boolean)
        ),
      ] as string[];

      const userProfilesMap = new Map<string, string | null>();
      if (userIds.length > 0) {
        try {
          const profiles = await sql`
            SELECT id, email FROM public.user_profiles
            WHERE id = ANY(${userIds}::uuid[])
          `;
          profiles.forEach((profile) => {
            const p = profile as { id: string; email: string | null };
            userProfilesMap.set(p.id, p.email);
          });
        } catch (e) {
          console.error('Discover: user_profiles query failed:', e);
        }
      }

      picked.forEach((recipe: Record<string, unknown>) => {
        const uid = recipe.user_id as string | null;
        const id = String((recipe as { id: string }).id);
        excludeIdSet.add(id);
        results.push({
          ...recipe,
          uploader_email: uid ? userProfilesMap.get(uid) || null : null,
          isExternal: false,
          externalProvider: undefined,
        });
      });
    }

    let remaining = limit - results.length;
    let preferredCuisine = cuisine;
    let preferredIngredients: string[] = [];
    let searchQuery: string | undefined = undefined;

    if (allowApi && (remaining > 0 || isGlobalSort)) {
      if (user) {
        try {
          const preferences = await getUserPreferences(user.id);
          if (
            !preferredCuisine &&
            preferences.liked_cuisines &&
            preferences.liked_cuisines.length > 0
          ) {
            preferredCuisine = preferences.liked_cuisines[0];
          }
          preferredIngredients = preferences.liked_ingredients || [];
          if (preferredIngredients.length > 0) {
            searchQuery = preferredIngredients[0];
          }
        } catch (e) {
          console.error('Discover: getUserPreferences failed:', e);
        }
      }

      if (!searchQuery) {
        searchQuery = discoverFilters.highProtein ? 'high protein dinner' : 'chicken';
      }

      try {
        const facetRows = isGlobalSort
          ? await fetchFacetDiscoverCoverageCandidates({
              cuisine: discoverFilters.cuisine,
              maxPrepTime: discoverFilters.maxPrepTime,
              difficulty: discoverFilters.difficulty,
              mealType: discoverFilters.mealType,
              excludedFacetKeys: parsedExclude.facetKeys,
              limit: GLOBAL_COVERAGE_SORT_MAX,
            })
          : await fetchFacetsForDiscover({
              limit: Math.max(remaining, fetchLimit - results.length),
              cuisine: preferredCuisine,
              maxPrepTime: maxPrepTime,
              excludedKeys: parsedExclude.facetKeys,
            });
        for (const row of facetRows) {
          if (!facetRowHasDiscoveryQuality(row)) continue;
          const rowId = `external-${row.source}-${row.source_id}`;
          if (excludeIdSet.has(rowId)) continue;
          excludeIdSet.add(rowId);
          results.push(facetRowToDiscoverRecipe(row));
        }
      } catch (e) {
        console.error('Discover: facet fetch failed:', e);
      }

      remaining = limit - results.length;
    }

    if (allowApi && remaining > 0 && !isGlobalSort) {
      try {
        const externalRecipes = await searchExternalRecipes({
          query: searchQuery ?? 'chicken',
          cuisine: preferredCuisine,
          diet: diet ?? (discoverFilters.highProtein ? 'high-protein' : undefined),
          maxPrepTime,
          maxResults: Math.max(remaining + 8, fetchLimit - results.length),
          ingredients: preferredIngredients.slice(0, 3),
        });

        const transformed = transformExternalRecipes(externalRecipes);

        await upsertFacetsFromExternalBatch(externalRecipes, transformed);

        for (let index = 0; index < externalRecipes.length; index++) {
          if (results.length >= fetchLimit) break;
          const external = externalRecipes[index];
          const tr = transformed[index];
          if (!external || !tr || !processedRecipeMeetsDiscoveryQuality(tr)) continue;
          const rid = `external-${external.provider}-${external.id}`;
          if (excludeIdSet.has(rid)) continue;
          excludeIdSet.add(rid);
          const now = new Date().toISOString();
          results.push({
            id: rid,
            user_id: null,
            title: tr.title,
            description: tr.description || null,
            image_url: external.image || null,
            source_url: external.sourceUrl || null,
            base_servings: tr.baseServings,
            prep_time: tr.prepTime,
            cook_time: tr.cookTime,
            difficulty: tr.difficulty,
            cuisine: tr.cuisine,
            category: tr.category,
            recipe_data: {
              ingredients: tr.ingredients,
              instructions: tr.instructions,
              nutrition: tr.nutrition,
            },
            created_at: now,
            updated_at: now,
            provider: external.provider,
            externalProvider: external.provider,
            isExternal: true,
            facetBacked: false,
          });
        }
      } catch (e) {
        console.error('Discover: external search failed:', e);
      }
    }

    const enrichStartedAt = Date.now();
    let enriched = [] as Awaited<ReturnType<typeof enrichRecipeRowsWithCoverage>>;
    if (results.length > 0) {
      if (user?.id) {
        const dbRecipeIds = results
          .map((recipe) => String((recipe as { id: string }).id))
          .filter((id) => isDatabaseRecipeId(id));
        const cacheMap = await loadCachedPantryMatches({
          userId: user.id,
          pantryVersion,
          storeKey: cacheStoreKey,
          recipeIds: dbRecipeIds,
        });
        const misses = results.filter((recipe) => {
          const id = String((recipe as { id: string }).id);
          if (!isDatabaseRecipeId(id)) return true;
          return !cacheMap.has(id);
        });
        const missingDbCount = misses.filter((recipe) =>
          isDatabaseRecipeId(String((recipe as { id: string }).id))
        ).length;
        cacheHits = dbRecipeIds.length - missingDbCount;
        cacheMisses = misses.length;
        const computedMisses = misses.length
          ? await enrichRecipeRowsWithCoverage(misses, {
              userId: user.id,
              storeId: storeIdParam || null,
              mealKcalTarget: mealKcalTarget ?? discoverFilters.maxCalories ?? null,
            })
          : [];
        if (computedMisses.length > 0) {
          await upsertPantryMatches({
            userId: user.id,
            pantryVersion,
            storeKey: cacheStoreKey,
            recipes: computedMisses,
            healthierFirst: discoverFilters.healthierFirst,
          });
        }
        const computedById = new Map(
          computedMisses.map((recipe) => [String((recipe as { id: string }).id), recipe])
        );
        enriched = results.map((recipe) => {
          const id = String((recipe as { id: string }).id);
          if (cacheMap.has(id)) return applyCachedCoverage(recipe, cacheMap.get(id)!);
          return (computedById.get(id) ?? recipe) as Record<string, unknown>;
        });
      } else {
        enriched = await enrichRecipeRowsWithCoverage(results, {
          userId: null,
          storeId: storeIdParam || null,
          mealKcalTarget: mealKcalTarget ?? discoverFilters.maxCalories ?? null,
        });
      }
    }
    stageMs.enrich = Date.now() - enrichStartedAt;
    const filtered = hasAnyDiscoverFilters
      ? enriched.filter((recipe) =>
          recipeMatchesDiscoverFilters(recipe, discoverFilters)
        )
      : enriched;
    stageMs.filter = Date.now() - enrichStartedAt - stageMs.enrich;
    const rankStartedAt = Date.now();
    const titleSort = (left: Record<string, unknown>, right: Record<string, unknown>) =>
      String(left.title ?? '').localeCompare(String(right.title ?? ''));
    const rankedBase =
      sortKey === 'pantry-match'
        ? [...filtered].sort(
            (left, right) =>
              (right.pantry_coverage ?? -1) - (left.pantry_coverage ?? -1) ||
              titleSort(left, right)
          )
        : sortKey === 'available-in-store'
          ? [...filtered].sort(
              (left, right) =>
                (right.availability_at_store ?? -1) - (left.availability_at_store ?? -1) ||
                titleSort(left, right)
            )
          : sortKey === 'healthiest'
            ? [...filtered].sort(
                (left, right) =>
                  (right.health_score ?? -1) - (left.health_score ?? -1) ||
                  titleSort(left, right)
              )
            : sortKey === 'fastest'
              ? [...filtered].sort((left, right) => {
                  const l =
                    totalRecipeMinutes(
                      left as { prep_time?: number | null; cook_time?: number | null }
                    ) ?? Number.MAX_SAFE_INTEGER;
                  const r =
                    totalRecipeMinutes(
                      right as { prep_time?: number | null; cook_time?: number | null }
                    ) ?? Number.MAX_SAFE_INTEGER;
                  return l - r || titleSort(left, right);
                })
              : sortDiscoverRecipes(filtered, {
                  healthierFirst: discoverFilters.healthierFirst,
                });
    const ranked = rankedBase.map((recipe) => ({
      ...recipe,
      discover_rank_score: scoreDiscoverRecipe(recipe, {
        healthierFirst: discoverFilters.healthierFirst,
      }),
    }));
    stageMs.rank = Date.now() - rankStartedAt;
    const sliced = ranked.slice(0, limit);

    const total = Math.max(ranked.length, corpusTotal);
    return NextResponse.json({
      recipes: sliced,
      total,
      limit,
      hasMore: total > limit,
    });
  } catch (error) {
    console.error('Error discovering recipes:', error);
    return NextResponse.json(
      {
        error: 'Failed to discover recipes',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  } finally {
    stageMs.total = Date.now() - startedAt;
    console.info('[discover] perf', {
      ...stageMs,
      cacheHits,
      cacheMisses,
    });
  }
}
