import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import {
  recipeMatchesDiscoverFilters,
  scoreDiscoverRecipe,
  sortDiscoverRecipes,
} from '@/lib/discover/filtering';
import {
  parseDiscoverFilterOptions,
  parseMealKcalTarget,
} from '@/lib/discover/request-filters';
import { totalRecipeMinutes } from '@/lib/discover/signals';
import { searchExternalRecipes } from '@/lib/recipes/external-apis';
import { transformExternalRecipes } from '@/lib/recipes/api-transformers';
import { Recipe } from '@/lib/types/recipe';
import { getSessionUser } from '@/lib/auth/session';
import { enrichRecipeRowsWithCoverage } from '@/lib/matching/enrich-recipes-api';
import { getUserPantryVersion } from '@/lib/discover/pantry-version';
import {
  applyCachedCoverage,
  loadCachedPantryMatches,
  storeScopeKey,
  upsertPantryMatches,
} from '@/lib/discover/pantry-match-cache';
import { isDatabaseRecipeId } from '@/lib/recipes/recipe-id';
import {
  countFacetsMatchingSearch,
  facetRowHasDiscoveryQuality,
  facetRowToDiscoverRecipe,
  searchFacetsMatchingQuery,
  upsertFacetsFromExternalBatch,
} from '@/lib/recipes/external-facets';
import { processedRecipeMeetsDiscoveryQuality } from '@/lib/discover/quality';
import {
  countMatchingLocalRecipes,
  fetchMatchingLocalRecipesPage,
} from '@/lib/recipes/local-recipe-search';
import {
  parsePrimarySourceSelections,
  parseRecipeSourceScope,
} from '@/lib/recipes/corpus-scope';

const PAGE_MAX = 60;
const PAGE_MIN = 1;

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

function clampPageSize(n: number): number {
  if (Number.isNaN(n)) return 24;
  return Math.min(PAGE_MAX, Math.max(PAGE_MIN, n));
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

export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  const stageMs: Record<string, number> = {};
  let cacheHits = 0;
  let cacheMisses = 0;
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q') || searchParams.get('query') || '';
    const discoverFilters = parseDiscoverFilterOptions(searchParams);
    const sortKey = parseSortKey(searchParams.get('sort'));
    const cuisine = discoverFilters.cuisine;
    const diet = searchParams.get('diet') || undefined;
    const maxPrepTime = discoverFilters.maxPrepTime;
    const maxResults = clampPageSize(
      searchParams.get('maxResults')
        ? parseInt(searchParams.get('maxResults')!, 10)
        : 24
    );
    const offset = Math.max(
      0,
      searchParams.get('offset') ? parseInt(searchParams.get('offset')!, 10) : 0
    );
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
    const includeLocal = searchParams.get('includeLocal') !== 'false';
    const includeApi = false;
    const storeIdParam = (searchParams.get('store_id') || '').trim();
    const mealKcalTarget = parseMealKcalTarget(searchParams);
    const cacheStoreKey = storeScopeKey(storeIdParam || null);

    const user = await getSessionUser();
    const pantryVersion = user?.id ? await getUserPantryVersion(user.id) : 0;

    const filters = {
      query,
      cuisine,
      maxPrepTime,
      includeWider: sourceScope === 'all',
      sourceScopes,
    };
    const includeWider = sourceScope === 'all';
    const localCount = includeLocal
      ? await countMatchingLocalRecipes(filters)
      : 0;
    const facetCount = includeApi ? await countFacetsMatchingSearch(filters) : 0;

    const results: Array<
      Recipe & {
        uploader_email?: string | null;
        isExternal?: boolean;
        externalProvider?: string;
        provider?: string;
        source?: 'local' | 'external';
        facetBacked?: boolean;
      }
    > = [];

    let skipRemaining = offset;
    let takeRemaining = maxResults;
    const candidateTake = Math.min(PAGE_MAX, Math.max(maxResults * 2, maxResults));

    if (includeLocal && takeRemaining > 0) {
      if (skipRemaining < localCount) {
        const localOffset = skipRemaining;
        const n = Math.min(candidateTake, localCount - skipRemaining);
        const localRecipes = await fetchMatchingLocalRecipesPage({
          ...filters,
          offset: localOffset,
          limit: n,
        });

        if (localRecipes?.length) {
          const sourceFiltered = localRecipes.filter((recipe) =>
            recipeMatchesSelectedSources(recipe, sourceScopes, includeWider)
          );
          const userIds = [
            ...new Set(
              sourceFiltered
                .map((r) => r.user_id as string | null)
                .filter(Boolean)
            ),
          ] as string[];

          const userProfilesMap = new Map<string, string | null>();
          if (userIds.length > 0) {
            const profiles = await sql`
              SELECT id, email FROM public.user_profiles
              WHERE id = ANY(${userIds}::uuid[])
            `;
            profiles.forEach((profile) => {
              const p = profile as { id: string; email: string | null };
              userProfilesMap.set(p.id, p.email);
            });
          }

          sourceFiltered.forEach((recipe) => {
            const r = recipe as unknown as Recipe;
            const uid = r.user_id;
            results.push({
              ...r,
              uploader_email: uid ? userProfilesMap.get(uid) || null : null,
              isExternal: false,
              source: 'local',
            });
          });
          takeRemaining = Math.max(0, takeRemaining - Math.min(maxResults, sourceFiltered.length));
        }
      }
      skipRemaining = Math.max(0, skipRemaining - localCount);
    }

    if (includeApi && takeRemaining > 0) {
      if (skipRemaining < facetCount) {
        const facetOffset = skipRemaining;
        const n = Math.min(candidateTake, facetCount - skipRemaining);
        const facetRows = await searchFacetsMatchingQuery({
          query,
          cuisine: cuisine ?? null,
          maxPrepTime: maxPrepTime ?? null,
          offset: facetOffset,
          limit: n,
        });
        for (const row of facetRows) {
          if (!facetRowHasDiscoveryQuality(row)) continue;
          const base = facetRowToDiscoverRecipe(row) as Record<string, unknown>;
          results.push({
            ...(base as unknown as Recipe),
            source: 'external',
            facetBacked: true,
          });
        }
        takeRemaining = Math.max(0, takeRemaining - Math.min(maxResults, facetRows.length));
      }
      skipRemaining = Math.max(0, skipRemaining - facetCount);
    }

    const shouldSearchExternal =
      includeApi &&
      (query.trim().length > 0 || results.length === 0) && takeRemaining > 0;

    let externalFetchedCount = 0;
    if (shouldSearchExternal && takeRemaining > 0) {
      const searchQuery = query.trim() || 'chicken';
      const externalRecipes = await searchExternalRecipes({
        query: searchQuery,
        cuisine,
        diet: diet ?? (discoverFilters.highProtein ? 'high-protein' : undefined),
        maxPrepTime,
        maxResults: candidateTake,
        offset: skipRemaining,
      });

      externalFetchedCount = externalRecipes.length;

      const transformed = transformExternalRecipes(externalRecipes);

      await upsertFacetsFromExternalBatch(externalRecipes, transformed);

      externalRecipes.forEach((external, index) => {
        const transformedRecipe = transformed[index];
        if (transformedRecipe && processedRecipeMeetsDiscoveryQuality(transformedRecipe)) {
          results.push({
            id: `external-${external.provider}-${external.id}`,
            user_id: null,
            title: transformedRecipe.title,
            description: transformedRecipe.description,
            image_url: external.image || null,
            source_url: external.sourceUrl || null,
            base_servings: transformedRecipe.baseServings,
            prep_time: transformedRecipe.prepTime,
            cook_time: transformedRecipe.cookTime,
            difficulty: transformedRecipe.difficulty,
            cuisine: transformedRecipe.cuisine,
            category: transformedRecipe.category,
            recipe_data: {
              ingredients: transformedRecipe.ingredients,
              instructions: transformedRecipe.instructions,
              nutrition: transformedRecipe.nutrition,
            },
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            uploader_email: null,
            isExternal: true,
            externalProvider: external.provider,
            provider: external.provider,
            source: 'external',
            facetBacked: false,
          } as Recipe & {
            uploader_email?: string | null;
            isExternal?: boolean;
            externalProvider?: string;
            provider?: string;
            source?: 'external';
            facetBacked?: boolean;
          });
        }
      });
    }

    const enrichStartedAt = Date.now();
    let enriched = [] as Awaited<ReturnType<typeof enrichRecipeRowsWithCoverage>>;
    if (results.length > 0) {
      if (user?.id) {
        const asRows = results as unknown as Record<string, unknown>[];
        const dbRecipeIds = asRows
          .map((recipe) => String((recipe as { id: string }).id))
          .filter((id) => isDatabaseRecipeId(id));
        const cacheMap = await loadCachedPantryMatches({
          userId: user.id,
          pantryVersion,
          storeKey: cacheStoreKey,
          recipeIds: dbRecipeIds,
        });
        const misses = asRows.filter((recipe) => {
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
        enriched = asRows.map((recipe) => {
          const id = String((recipe as { id: string }).id);
          if (cacheMap.has(id)) return applyCachedCoverage(recipe, cacheMap.get(id)!);
          return (computedById.get(id) ?? recipe) as Record<string, unknown>;
        });
      } else {
        enriched = await enrichRecipeRowsWithCoverage(
          results as unknown as Record<string, unknown>[],
          {
            userId: null,
            storeId: storeIdParam || null,
            mealKcalTarget: mealKcalTarget ?? discoverFilters.maxCalories ?? null,
          }
        );
      }
    }
    stageMs.enrich = Date.now() - enrichStartedAt;
    const filtered = enriched.filter((recipe) =>
      recipeMatchesDiscoverFilters(recipe, discoverFilters)
    );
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
    const served = ranked.slice(0, maxResults);

    const totalKnownMatches = localCount + facetCount + externalFetchedCount;
    const servedEnd = offset + served.length;
    const hasMoreInDb = servedEnd < localCount + facetCount;
    const externalLikelyHasMore =
      shouldSearchExternal &&
      takeRemaining > 0 &&
      externalFetchedCount >= candidateTake;
    const hasMore = ranked.length > maxResults || hasMoreInDb || externalLikelyHasMore;
    const total = Math.max(
      totalKnownMatches,
      servedEnd + (hasMore ? 1 : 0)
    );

    return NextResponse.json({
      recipes: served,
      total,
      offset,
      maxResults,
      hasMore,
      counts: {
        local: localCount,
        facets: facetCount,
      },
    });
  } catch (error) {
    console.error('Error searching recipes:', error);
    return NextResponse.json(
      {
        error: 'Failed to search recipes',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  } finally {
    stageMs.total = Date.now() - startedAt;
    console.info('[search] perf', {
      ...stageMs,
      cacheHits,
      cacheMisses,
    });
  }
}
