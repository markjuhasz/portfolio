'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import PageHeader from '@/components/shell/PageHeader';
import DiscoverContextPanel, {
  DISCOVER_DIETARY_OPTIONS,
  type DiscoverFilterDraft,
} from '@/components/discover/DiscoverContextPanel';
import DiscoverRecipeCard from '@/components/discover/DiscoverRecipeCard';
import { useShell } from '@/lib/shell/context';
import { useMinWidthXl } from '@/lib/hooks/useMinWidth';
import {
  DEFAULT_SELECTED_STORE,
  getEffectiveDailyCalorieTarget,
  getSelectedStore,
  subscribePreferencesChanged,
} from '@/lib/app-preferences';
import {
  DEFAULT_DISCOVERY_PREFERENCES,
  getDiscoveryPreferences,
  setDiscoveryPreferences,
} from '@/lib/discovery-prefs';
import { totalRecipeMinutes } from '@/lib/discover/signals';
import type { DiscoverDietKey, DiscoverRecipeAugmentation, DiscoverSortKey } from '@/lib/discover/types';
import type { Recipe } from '@/lib/types/recipe';

type RecipeWithUploader = Recipe &
  DiscoverRecipeAugmentation & {
    uploader_email?: string | null;
    isExternal?: boolean;
    externalProvider?: string;
    availability_at_store?: number;
    low_store_availability?: boolean;
    pantry_coverage?: number;
    low_pantry_availability?: boolean;
    facetBacked?: boolean;
  };

const DISCOVER_TTL_MS = 25 * 60 * 1000;
const FILTER_QUERY_KEYS = [
  'q',
  'source',
  'sourceScope',
  'sourceScopes',
  'cuisine',
  'includeIngredients',
  'excludeIngredients',
  'diet',
  'maxPrepTime',
  'difficulty',
  'mealType',
  'maxCalories',
  'minProtein',
  'minPantryCoverage',
  'storeMatchOnly',
  'storeMatchMin',
  'highProtein',
  'lowerSugar',
  'healthierFirst',
  'sort',
  'limit',
] as const;
const DIETARY_KEYS = DISCOVER_DIETARY_OPTIONS.map((option) => option.key);

function parseBooleanParam(value: string | null): boolean | undefined {
  if (value == null) return undefined;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return undefined;
}

function boolish(value: boolean): string {
  return value ? 'true' : 'false';
}

function parseRecipeSources(
  value: string | null
): Array<'bbc-goodfood' | 'epicurious-13k' | 'streetkitchen'> {
  const fallback: Array<'bbc-goodfood' | 'epicurious-13k' | 'streetkitchen'> = [
    'bbc-goodfood',
    'epicurious-13k',
    'streetkitchen',
  ];
  if (!value || !value.trim()) return fallback;
  const selected = value
    .split(',')
    .map((item) => item.trim())
    .filter((item): item is 'bbc-goodfood' | 'epicurious-13k' | 'streetkitchen' =>
      item === 'bbc-goodfood' || item === 'epicurious-13k' || item === 'streetkitchen'
    );
  return selected.length > 0 ? Array.from(new Set(selected)) : fallback;
}

function cacheKeyForBrowse(
  storeId: string | null,
  fingerprint: string,
  limit: number,
  sourceScopes: Array<'bbc-goodfood' | 'epicurious-13k' | 'streetkitchen'>
) {
  return `wft_discover_browse_v5:${storeId ?? ''}:${sourceScopes.join(',')}:${fingerprint}:${limit}`;
}

function mergeById(
  prev: RecipeWithUploader[],
  incoming: RecipeWithUploader[]
): RecipeWithUploader[] {
  const seen = new Set(prev.map((r) => r.id));
  const next = [...prev];
  for (const r of incoming) {
    if (!seen.has(r.id)) {
      seen.add(r.id);
      next.push(r);
    }
  }
  return next;
}

function DiscoverSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-hidden>
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-border-subtle bg-white overflow-hidden animate-pulse"
        >
          <div className="aspect-video bg-black/[0.06]" />
          <div className="p-4 space-y-2">
            <div className="h-4 bg-black/[0.06] rounded w-3/4" />
            <div className="h-3 bg-black/[0.05] rounded w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function formatDietaryLabel(key: DiscoverDietKey): string {
  return DISCOVER_DIETARY_OPTIONS.find((option) => option.key === key)?.label ?? key;
}

function sortRecipesForView(recipes: RecipeWithUploader[], sortKey: DiscoverSortKey) {
  const next = [...recipes];
  const titleSort = (left: RecipeWithUploader, right: RecipeWithUploader) =>
    left.title.localeCompare(right.title);

  switch (sortKey) {
    case 'pantry-match':
      return next.sort(
        (left, right) =>
          (right.pantry_coverage ?? -1) - (left.pantry_coverage ?? -1) || titleSort(left, right)
      );
    case 'healthiest':
      return next.sort(
        (left, right) =>
          (right.health_score ?? -1) - (left.health_score ?? -1) || titleSort(left, right)
      );
    case 'fastest':
      return next.sort((left, right) => {
        const l = totalRecipeMinutes(left) ?? Number.MAX_SAFE_INTEGER;
        const r = totalRecipeMinutes(right) ?? Number.MAX_SAFE_INTEGER;
        return l - r || titleSort(left, right);
      });
    case 'available-in-store':
      return next.sort((left, right) => {
        const l = (left.all_missing_available_at_store ? 1 : 0) + (left.availability_at_store ?? 0);
        const r =
          (right.all_missing_available_at_store ? 1 : 0) + (right.availability_at_store ?? 0);
        return r - l || titleSort(left, right);
      });
    default:
      return next;
  }
}

function DiscoverPageInner() {
  const { setUtility } = useShell();
  const xlUp = useMinWidthXl();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const qParam = (searchParams.get('q') || '').trim();
  const isSearchMode = qParam.length > 0;
  const sortKey = (searchParams.get('sort') || 'pantry-match') as DiscoverSortKey;
  const recipeSourceParamRaw =
    searchParams.get('sourceScopes') ??
    (searchParams.get('sourceScope') ?? searchParams.get('source'));
  const recipeSources = useMemo(
    () => parseRecipeSources(recipeSourceParamRaw),
    [recipeSourceParamRaw]
  );
  const recipeSourceParam = useMemo(() => recipeSources.join(','), [recipeSources]);
  const urlCuisine = searchParams.get('cuisine') || '';
  const urlIncludeIngredients = searchParams.get('includeIngredients') || '';
  const urlExcludeIngredients = searchParams.get('excludeIngredients') || '';
  const urlDiet = searchParams.get('diet') || '';
  const urlMaxPrep = searchParams.get('maxPrepTime') || '';
  const urlDifficulty = searchParams.get('difficulty') || '';
  const urlMealType = searchParams.get('mealType') || '';
  const urlMaxCalories = searchParams.get('maxCalories') || '';
  const urlMinProtein = searchParams.get('minProtein') || '';
  const urlMinPantryCoverage = searchParams.get('minPantryCoverage') || '';
  const urlStoreMatchMin = searchParams.get('storeMatchMin') || '';
  const urlStoreMatchOnly = searchParams.get('storeMatchOnly') === 'true';
  const urlHighProtein = searchParams.get('highProtein') === 'true';
  const urlLowerSugar = searchParams.get('lowerSugar') === 'true';
  const urlHealthierFirst = searchParams.get('healthierFirst') === 'true';
  const urlLimit = searchParams.get('limit');
  const browseLimit = useMemo(() => {
    const n = urlLimit ? parseInt(urlLimit, 10) : 24;
    if (Number.isNaN(n)) return 24;
    return Math.min(48, Math.max(12, n));
  }, [urlLimit]);

  // SSR + first client paint must match: do not read localStorage in useState initializers.
  const [storePref, setStorePref] = useState(() => DEFAULT_SELECTED_STORE);
  const [dailyKcalTarget, setDailyKcalTarget] = useState<number | null>(null);
  const [discoveryPrefs, setDiscoveryPrefs] = useState(() => DEFAULT_DISCOVERY_PREFERENCES);

  const [recipes, setRecipes] = useState<RecipeWithUploader[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadMoreBrowse, setLoadMoreBrowse] = useState(false);
  const [loadMoreSearch, setLoadMoreSearch] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [browseHasMore, setBrowseHasMore] = useState(false);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [availableTotal, setAvailableTotal] = useState<number | null>(null);
  const [availableTotalIsLowerBound, setAvailableTotalIsLowerBound] = useState(false);
  const [searchOffset, setSearchOffset] = useState(0);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

  const [searchInput, setSearchInput] = useState(qParam);
  const [draft, setDraft] = useState<DiscoverFilterDraft>({
    source: 'bbc-goodfood,epicurious-13k,streetkitchen',
    cuisine: '',
    includeIngredients: '',
    excludeIngredients: '',
    diet: '',
    maxPrepTime: '',
    difficulty: '',
    mealType: '',
    maxCalories: '',
    minProtein: '',
    minPantryCoverage: '',
    storeMatchOnly: false,
    storeMatchMin: '',
    highProtein: false,
    lowerSugar: false,
    healthierFirst: false,
    dietary: {},
  });

  const searchFieldRef = useRef<HTMLInputElement>(null);

  const recipesRef = useRef<RecipeWithUploader[]>([]);
  recipesRef.current = recipes;
  const searchOffsetRef = useRef(0);
  searchOffsetRef.current = searchOffset;
  const mealKcalTarget = useMemo(
    () => (dailyKcalTarget != null ? Math.round(dailyKcalTarget * 0.35) : null),
    [dailyKcalTarget]
  );
  const sourceContext = searchParams.get('from') || '';

  useEffect(() => {
    const sync = () => {
      setStorePref(getSelectedStore());
      setDailyKcalTarget(getEffectiveDailyCalorieTarget());
      setDiscoveryPrefs(getDiscoveryPreferences());
    };
    sync();
    return subscribePreferencesChanged(sync);
  }, []);

  useEffect(() => {
    if (!isFiltersOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isFiltersOpen]);

  useEffect(() => {
    if (xlUp) setIsFiltersOpen(false);
  }, [xlUp]);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  const explicitDietary = useMemo(
    () =>
      Object.fromEntries(
        DIETARY_KEYS.map((key) => [key, parseBooleanParam(searchParams.get(key))])
      ) as Partial<Record<DiscoverDietKey, boolean | undefined>>,
    [searchParams]
  );
  const effectiveDietary = useMemo(
    () =>
      Object.fromEntries(
        DIETARY_KEYS.map((key) => [
          key,
          explicitDietary[key] ?? Boolean(discoveryPrefs.dietary[key]),
        ])
      ) as Partial<Record<DiscoverDietKey, boolean>>,
    [discoveryPrefs.dietary, explicitDietary]
  );
  const persistentDietaryChips = useMemo(
    () =>
      DIETARY_KEYS.filter((key) => discoveryPrefs.dietary[key]).map((key) => formatDietaryLabel(key)),
    [discoveryPrefs.dietary]
  );
  const resolvedFingerprint = useMemo(
    () =>
      JSON.stringify({
        sortKey,
        cuisine: urlCuisine,
        includeIngredients: urlIncludeIngredients,
        excludeIngredients: urlExcludeIngredients,
        source: recipeSourceParam,
        diet: urlDiet,
        maxPrepTime: urlMaxPrep,
        difficulty: urlDifficulty,
        mealType: urlMealType,
        maxCalories: urlMaxCalories,
        minProtein: urlMinProtein,
        minPantryCoverage: urlMinPantryCoverage,
        storeMatchOnly: urlStoreMatchOnly,
        storeMatchMin: urlStoreMatchMin,
        highProtein: urlHighProtein,
        lowerSugar: urlLowerSugar,
        healthierFirst: urlHealthierFirst,
        effectiveDietary,
        mealKcalTarget,
      }),
    [
      effectiveDietary,
      mealKcalTarget,
      recipeSourceParam,
      sortKey,
      urlCuisine,
      urlExcludeIngredients,
      urlDiet,
      urlDifficulty,
      urlHighProtein,
      urlHealthierFirst,
      urlLowerSugar,
      urlIncludeIngredients,
      urlMaxCalories,
      urlMaxPrep,
      urlMealType,
      urlMinPantryCoverage,
      urlMinProtein,
      urlStoreMatchMin,
      urlStoreMatchOnly,
    ]
  );

  useEffect(() => {
    setDraft({
      cuisine: urlCuisine,
      includeIngredients: urlIncludeIngredients,
      excludeIngredients: urlExcludeIngredients,
      source: recipeSourceParam,
      diet: urlDiet,
      maxPrepTime: urlMaxPrep,
      difficulty: urlDifficulty,
      mealType: urlMealType,
      maxCalories: urlMaxCalories,
      minProtein: urlMinProtein,
      minPantryCoverage: urlMinPantryCoverage,
      storeMatchOnly: urlStoreMatchOnly,
      storeMatchMin: urlStoreMatchMin,
      highProtein: urlHighProtein,
      lowerSugar: urlLowerSugar,
      healthierFirst: urlHealthierFirst,
      dietary: effectiveDietary,
    });
  }, [
    effectiveDietary,
    recipeSourceParam,
    urlCuisine,
    urlDiet,
    urlDifficulty,
    urlHighProtein,
    urlHealthierFirst,
    urlLowerSugar,
    urlMaxCalories,
    urlMaxPrep,
    urlMealType,
    urlMinPantryCoverage,
    urlMinProtein,
    urlStoreMatchMin,
    urlStoreMatchOnly,
    urlIncludeIngredients,
    urlExcludeIngredients,
  ]);

  const updateUrlParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const applyEffectiveFilters = useCallback(
    (params: URLSearchParams) => {
      if (storePref.storeId) params.set('store_id', storePref.storeId);
      if (sortKey !== 'pantry-match') params.set('sort', sortKey);
      params.delete('source');
      params.delete('sourceScope');
      if (recipeSourceParam.trim()) params.set('sourceScopes', recipeSourceParam);
      if (urlCuisine.trim()) params.set('cuisine', urlCuisine.trim());
      if (urlIncludeIngredients.trim()) params.set('includeIngredients', urlIncludeIngredients.trim());
      if (urlExcludeIngredients.trim()) params.set('excludeIngredients', urlExcludeIngredients.trim());
      if (urlDiet.trim()) params.set('diet', urlDiet.trim());
      if (urlMaxPrep.trim()) params.set('maxPrepTime', urlMaxPrep.trim());
      if (urlDifficulty.trim()) params.set('difficulty', urlDifficulty.trim());
      if (urlMealType.trim()) params.set('mealType', urlMealType.trim());
      if (urlMaxCalories.trim()) params.set('maxCalories', urlMaxCalories.trim());
      if (urlMinProtein.trim()) params.set('minProtein', urlMinProtein.trim());
      if (urlMinPantryCoverage.trim()) params.set('minPantryCoverage', urlMinPantryCoverage.trim());
      if (urlStoreMatchMin.trim()) params.set('storeMatchMin', urlStoreMatchMin.trim());
      if (urlStoreMatchOnly) params.set('storeMatchOnly', 'true');
      if (urlHighProtein) params.set('highProtein', 'true');
      if (urlLowerSugar) params.set('lowerSugar', 'true');
      if (urlHealthierFirst) params.set('healthierFirst', 'true');
      if (mealKcalTarget != null) params.set('meal_kcal_target', String(mealKcalTarget));
      DIETARY_KEYS.forEach((key) => {
        if (effectiveDietary[key]) params.set(key, 'true');
      });
    },
    [
      effectiveDietary,
      mealKcalTarget,
      recipeSourceParam,
      sortKey,
      storePref.storeId,
      urlCuisine,
      urlExcludeIngredients,
      urlDiet,
      urlDifficulty,
      urlHighProtein,
      urlHealthierFirst,
      urlLowerSugar,
      urlIncludeIngredients,
      urlMaxCalories,
      urlMaxPrep,
      urlMealType,
      urlMinPantryCoverage,
      urlMinProtein,
      urlStoreMatchMin,
      urlStoreMatchOnly,
    ]
  );

  const fetchBrowse = useCallback(
    async (opts: { append: boolean; isRefresh: boolean }) => {
      setLoadError(null);
      const append = opts.append;
      if (append) {
        setLoadMoreBrowse(true);
      } else if (opts.isRefresh) {
        setIsRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        if (
          !append &&
          !opts.isRefresh &&
          !isSearchMode &&
          typeof window !== 'undefined'
        ) {
          const ck = cacheKeyForBrowse(
            storePref.storeId ?? null,
            resolvedFingerprint,
            browseLimit,
            recipeSources
          );
          try {
            const raw = sessionStorage.getItem(ck);
            if (raw) {
              const parsed = JSON.parse(raw) as {
                at: number;
                recipes: RecipeWithUploader[];
                hasMore?: boolean;
                total?: number;
              };
              if (
                Date.now() - parsed.at < DISCOVER_TTL_MS &&
                Array.isArray(parsed.recipes) &&
                parsed.recipes.length > 0
              ) {
                setRecipes(parsed.recipes);
                setBrowseHasMore(Boolean(parsed.hasMore));
                setAvailableTotal(
                  typeof parsed.total === 'number' ? parsed.total : parsed.recipes.length
                );
                setAvailableTotalIsLowerBound(false);
                setLoading(false);
                setIsRefreshing(false);
                return;
              }
            }
          } catch {
            /* ignore */
          }
        }

        const params = new URLSearchParams();
        params.set('limit', String(browseLimit));
        applyEffectiveFilters(params);
        if (append && recipesRef.current.length > 0) {
          const ids = recipesRef.current.map((r) => r.id).join(',');
          if (ids) params.set('exclude_ids', ids);
        }

        const res = await fetch(`/api/recipes/discover?${params}`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Discover failed: ${res.status}`);
        }
        const list = (data.recipes || []) as RecipeWithUploader[];
        const hasMore = Boolean(data.hasMore);
        const total = typeof data.total === 'number' ? data.total : list.length;
        setBrowseHasMore(hasMore);
        if (append) {
          const merged = mergeById(recipesRef.current, list);
          setRecipes(merged);
          setAvailableTotal((prev) => Math.max(prev ?? 0, total, merged.length));
          setAvailableTotalIsLowerBound(false);
        } else {
          setRecipes(list);
          setAvailableTotal(total);
          setAvailableTotalIsLowerBound(false);
          if (!isSearchMode && typeof window !== 'undefined') {
            try {
              const ck = cacheKeyForBrowse(
                storePref.storeId ?? null,
                resolvedFingerprint,
                browseLimit,
                recipeSources
              );
              sessionStorage.setItem(
                ck,
                JSON.stringify({ at: Date.now(), recipes: list, hasMore, total })
              );
            } catch {
              /* quota */
            }
          }
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Unknown error';
        console.error(e);
        setLoadError(message);
        if (!append) setRecipes([]);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
        setLoadMoreBrowse(false);
      }
    },
    [
      applyEffectiveFilters,
      browseLimit,
      isSearchMode,
      recipeSources,
      resolvedFingerprint,
      storePref.storeId,
    ]
  );

  const fetchSearch = useCallback(
    async (opts: { append: boolean; resetOffset: boolean }) => {
      setLoadError(null);
      const append = opts.append;
      const nextOffset = opts.resetOffset ? 0 : searchOffsetRef.current;

      if (opts.resetOffset) {
        setSearchOffset(0);
        searchOffsetRef.current = 0;
      }

      if (append) {
        setLoadMoreSearch(true);
      } else {
        setIsSearching(true);
        setLoading(true);
      }

      try {
        const pageSize = 36;
        const params = new URLSearchParams({
          query: qParam,
          includeLocal: 'true',
          maxResults: String(pageSize),
          offset: String(nextOffset),
        });
        applyEffectiveFilters(params);

        const res = await fetch(`/api/recipes/search?${params}`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Search failed: ${res.status}`);
        }
        const list = (data.recipes || []) as RecipeWithUploader[];
        const hasMore = Boolean(data.hasMore);
        const total = typeof data.total === 'number' ? data.total : nextOffset + list.length;
        setSearchHasMore(hasMore);
        setAvailableTotal(total);
        setAvailableTotalIsLowerBound(hasMore && total <= nextOffset + list.length);
        if (append) {
          setRecipes((prev) => mergeById(prev, list));
          setSearchOffset((o) => {
            const n = o + list.length;
            searchOffsetRef.current = n;
            return n;
          });
        } else {
          setRecipes(list);
          const n = list.length;
          setSearchOffset(n);
          searchOffsetRef.current = n;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Unknown error';
        console.error(e);
        setLoadError(message);
        if (!append) setRecipes([]);
      } finally {
        setLoading(false);
        setIsSearching(false);
        setLoadMoreSearch(false);
      }
    },
    [applyEffectiveFilters, qParam]
  );

  useEffect(() => {
    if (isSearchMode) {
      void fetchSearch({ append: false, resetOffset: true });
    } else {
      void fetchBrowse({ append: false, isRefresh: false });
    }
  }, [isSearchMode, qParam, resolvedFingerprint, fetchBrowse, fetchSearch]);

  const onDraftChange = useCallback((patch: Partial<DiscoverFilterDraft>) => {
    setDraft((prev) => ({
      ...prev,
      ...patch,
      dietary: patch.dietary ? { ...prev.dietary, ...patch.dietary } : prev.dietary,
    }));
  }, []);

  const onDietaryToggle = useCallback((key: DiscoverDietKey) => {
    setDraft((prev) => ({
      ...prev,
      dietary: { ...prev.dietary, [key]: !prev.dietary[key] },
    }));
  }, []);

  const commitDraftToUrl = useCallback(
    (nextQuery?: string) => {
      updateUrlParams((params) => {
        const stringFields: Array<[key: string, value: string]> = [
          ['sourceScopes', draft.source],
          ['cuisine', draft.cuisine],
          ['includeIngredients', draft.includeIngredients],
          ['excludeIngredients', draft.excludeIngredients],
          ['diet', draft.diet],
          ['maxPrepTime', draft.maxPrepTime],
          ['difficulty', draft.difficulty],
          ['mealType', draft.mealType],
          ['maxCalories', draft.maxCalories],
          ['minProtein', draft.minProtein],
          ['minPantryCoverage', draft.minPantryCoverage],
          ['storeMatchMin', draft.storeMatchMin],
        ];
        stringFields.forEach(([key, value]) => {
          if (value.trim()) params.set(key, value.trim());
          else params.delete(key);
        });

        const booleanFields: Array<[key: string, value: boolean]> = [
          ['storeMatchOnly', draft.storeMatchOnly],
          ['highProtein', draft.highProtein],
          ['lowerSugar', draft.lowerSugar],
          ['healthierFirst', draft.healthierFirst],
        ];
        booleanFields.forEach(([key, value]) => {
          if (value) params.set(key, 'true');
          else params.delete(key);
        });

        DIETARY_KEYS.forEach((key) => {
          const prefValue = Boolean(discoveryPrefs.dietary[key]);
          const draftValue = Boolean(draft.dietary[key]);
          if (draftValue === prefValue) {
            params.delete(key);
            return;
          }
          params.set(key, boolish(draftValue));
        });

        if (nextQuery !== undefined) {
          if (nextQuery.trim()) params.set('q', nextQuery.trim());
          else params.delete('q');
        }
      });
      setIsFiltersOpen(false);
    },
    [discoveryPrefs.dietary, draft, updateUrlParams]
  );

  const resetSessionFilters = useCallback(
    (includeSearch: boolean) => {
      // "Reset session filters" should also clear persisted dietary defaults,
      // otherwise local-only sources can still appear empty due to hidden defaults.
      setDiscoveryPreferences({ dietary: {} });
      setDiscoveryPrefs(DEFAULT_DISCOVERY_PREFERENCES);
      updateUrlParams((params) => {
        FILTER_QUERY_KEYS.forEach((key) => {
          if (!includeSearch && key === 'q') return;
          params.delete(key);
        });
        DIETARY_KEYS.forEach((key) => params.delete(key));
      });
      if (includeSearch) setSearchInput('');
      setIsFiltersOpen(false);
    },
    [updateUrlParams]
  );

  const handleSearchSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      commitDraftToUrl(searchInput);
    },
    [commitDraftToUrl, searchInput]
  );

  const handleClearSearch = useCallback(() => {
    setSearchInput('');
    updateUrlParams((params) => {
      params.delete('q');
    });
  }, [updateUrlParams]);

  const onBrowseLimitChange = useCallback(
    (n: number) => {
      updateUrlParams((params) => {
        params.set('limit', String(n));
      });
    },
    [updateUrlParams]
  );

  useEffect(() => {
    if (!xlUp) {
      setUtility(null);
      return;
    }
    setUtility(
      <DiscoverContextPanel
        isSearchMode={isSearchMode}
        searchFieldRef={searchFieldRef}
        browseLimit={browseLimit}
        onBrowseLimitChange={onBrowseLimitChange}
        draft={draft}
        onDraftChange={onDraftChange}
        onDietaryToggle={onDietaryToggle}
        onApplyFilters={() => commitDraftToUrl()}
        onResetAll={() => resetSessionFilters(false)}
        searchInput={searchInput}
        onSearchInput={setSearchInput}
        isSearching={isSearching}
        onSearchSubmit={handleSearchSubmit}
        onClearSearch={handleClearSearch}
        persistentDietaryChips={persistentDietaryChips}
      />
    );
    return () => setUtility(null);
  }, [
    browseLimit,
    commitDraftToUrl,
    draft,
    handleClearSearch,
    handleSearchSubmit,
    isSearchMode,
    isSearching,
    onBrowseLimitChange,
    xlUp,
    onDietaryToggle,
    onDraftChange,
    persistentDietaryChips,
    resetSessionFilters,
    searchInput,
    setUtility,
  ]);

  const handleLoadMoreBrowse = () => {
    void fetchBrowse({ append: true, isRefresh: false });
  };

  const handleLoadMoreSearch = () => {
    void fetchSearch({ append: true, resetOffset: false });
  };

  const displayedRecipes = useMemo(
    () => sortRecipesForView(recipes, sortKey),
    [recipes, sortKey]
  );
  const activeFilterCount = useMemo(() => {
    const sourceCount = recipeSources.length < 3 ? 1 : 0;
    const values = [
      urlCuisine,
      urlIncludeIngredients,
      urlExcludeIngredients,
      urlDiet,
      urlMaxPrep,
      urlDifficulty,
      urlMealType,
      urlMaxCalories,
      urlMinProtein,
      urlMinPantryCoverage,
      urlStoreMatchMin,
    ].filter((value) => value.trim().length > 0).length;
    const toggles = [urlStoreMatchOnly, urlHighProtein, urlLowerSugar, urlHealthierFirst].filter(Boolean)
      .length;
    const dietaryCount = Object.values(effectiveDietary).filter(Boolean).length;
    return sourceCount + values + toggles + dietaryCount;
  }, [
    effectiveDietary,
    recipeSources,
    urlCuisine,
    urlExcludeIngredients,
    urlDiet,
    urlDifficulty,
    urlHealthierFirst,
    urlHighProtein,
    urlLowerSugar,
    urlIncludeIngredients,
    urlMaxCalories,
    urlMaxPrep,
    urlMealType,
    urlMinPantryCoverage,
    urlMinProtein,
    urlStoreMatchMin,
    urlStoreMatchOnly,
  ]);

  const storeSubtitle = `Based on your pantry and ${storePref.label} ${storePref.city}`;
  const goalSubtitle = mealKcalTarget
    ? `Good for your ${mealKcalTarget} kcal dinner target`
    : null;
  const sourceSubtitle =
    sourceContext === 'tonight'
      ? 'More curated alternatives to tonight’s default pick'
      : sourceContext === 'plan'
        ? 'Browse more realistic options for your plan'
        : sourceContext === 'fridge'
          ? 'Quick matches from what is already in your fridge'
          : null;
  const emptyHint = isSearchMode
    ? 'No recipes matched that search with your current filters. Try clearing one or two filters first.'
    : activeFilterCount > 0
      ? 'These filters are probably too strict for the current candidate set. Relax a couple and try again.'
      : 'Nothing matched yet. Refresh for a new curated mix or broaden your filters.';
  const totalForSummary = useMemo(() => {
    const shown = displayedRecipes.length;
    if (availableTotal == null) return shown;
    return Math.max(shown, availableTotal);
  }, [availableTotal, displayedRecipes.length]);
  const resultSummaryLabel = `${totalForSummary}${availableTotalIsLowerBound ? '+' : ''} result${totalForSummary === 1 && !availableTotalIsLowerBound ? '' : 's'} available`;

  return (
    <div>
      <PageHeader
        title="Discover"
        description={sourceSubtitle ?? storeSubtitle}
        action={
          <Link
            href="/browse/tonight"
            className="inline-flex rounded-lg bg-botanical px-4 py-2 text-sm font-semibold text-white hover:bg-botanical-hover"
          >
            Back to Tonight
          </Link>
        }
      />

      <div className="mb-6 space-y-4">
        {goalSubtitle ? (
          <p className="text-sm text-ink-muted">{goalSubtitle}</p>
        ) : null}

        {!xlUp ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIsFiltersOpen(true)}
              className="rounded-full border border-border-subtle bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-black/[0.04]"
            >
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </button>
          </div>
        ) : null}

        {persistentDietaryChips.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {persistentDietaryChips.map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-border-subtle bg-paper px-3 py-1.5 text-xs font-medium text-ink-muted"
              >
                Default: {chip}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {loading && recipes.length === 0 ? (
        <div role="status" aria-busy className="space-y-4">
          <p className="text-center text-sm text-ink-muted py-2">Loading recipes…</p>
          <DiscoverSkeleton />
        </div>
      ) : !recipes || recipes.length === 0 ? (
        <div className="text-center py-16 rounded-2xl border border-border-subtle bg-white">
          {loadError ? (
            <p className="text-terracotta text-sm mb-2 font-medium" role="alert">
              {loadError}
            </p>
          ) : null}
          <p className="text-ink-muted mb-4 max-w-md mx-auto">{emptyHint}</p>
          <div className="flex flex-wrap gap-2 justify-center">
            <button
              type="button"
              onClick={() => resetSessionFilters(false)}
              className="inline-block border border-border-subtle text-ink px-6 py-3 rounded-lg hover:bg-black/[0.04] font-medium"
            >
              Reset session filters
            </button>
            {isSearchMode ? (
              <button
                type="button"
                onClick={handleClearSearch}
                className="inline-block border border-border-subtle text-ink px-6 py-3 rounded-lg hover:bg-black/[0.04] font-medium"
              >
                Clear search
              </button>
            ) : null}
            <Link
              href="/recipes/new"
              className="inline-block bg-botanical text-white px-6 py-3 rounded-lg hover:bg-botanical-hover font-medium"
            >
              Add recipe
            </Link>
          </div>
        </div>
      ) : (
        <>
          <p className="mb-1 font-display text-lg font-semibold text-ink">
            {resultSummaryLabel}
          </p>
          <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm text-ink-muted">
            {!isSearchMode ? (
              <span>
                Showing {displayedRecipes.length} recipe{displayedRecipes.length !== 1 ? 's' : ''}
                {browseHasMore ? ' (more available)' : ''}
              </span>
            ) : (
              <span>
                {displayedRecipes.length} result{displayedRecipes.length !== 1 ? 's' : ''} for &quot;{qParam}&quot;
                {searchHasMore ? ' — more on next page' : ''}
              </span>
            )}
            <div className="flex flex-wrap gap-3 items-center">
              <label htmlFor="discover-sort" className="text-xs font-medium uppercase tracking-wide">
                Sort
              </label>
              <select
                id="discover-sort"
                value={sortKey}
                onChange={(e) =>
                  updateUrlParams((params) => {
                    if (e.target.value === 'pantry-match') params.delete('sort');
                    else params.set('sort', e.target.value);
                  })
                }
                className="rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink"
              >
                <option value="pantry-match">Pantry match</option>
                <option value="best-match">Best match</option>
                <option value="healthiest">Healthiest</option>
                <option value="fastest">Fastest</option>
                <option value="available-in-store">Available in your store</option>
              </select>
              {!isSearchMode && isRefreshing ? (
                <span className="text-botanical font-medium">Refreshing...</span>
              ) : null}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedRecipes.map((recipe) => (
              <DiscoverRecipeCard
                key={recipe.id}
                recipe={recipe}
                hasStorePreference={Boolean(storePref.storeId)}
              />
            ))}
          </div>
          {(isSearchMode ? searchHasMore : browseHasMore) ? (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                disabled={loadMoreBrowse || loadMoreSearch}
                onClick={isSearchMode ? handleLoadMoreSearch : handleLoadMoreBrowse}
                className="px-6 py-3 rounded-lg border-2 border-botanical text-botanical font-semibold hover:bg-soft-blue/50 disabled:opacity-50"
              >
                {loadMoreBrowse || loadMoreSearch ? 'Loading…' : 'Load more'}
              </button>
            </div>
          ) : null}
        </>
      )}

      <AnimatePresence>
        {!xlUp && isFiltersOpen ? (
          <>
            <motion.button
              type="button"
              aria-label="Close filters"
              className="fixed inset-0 z-40 bg-black/40"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsFiltersOpen(false)}
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 280, damping: 30 }}
              className="fixed inset-x-0 bottom-0 z-50 max-h-[88vh] rounded-t-3xl border border-border-subtle bg-paper px-4 pb-6 pt-4 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">Filters</h2>
                  <p className="text-sm text-ink-muted">Calm, practical, and pantry-aware.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFiltersOpen(false)}
                  className="rounded-full border border-border-subtle px-3 py-1.5 text-sm font-medium text-ink"
                >
                  Close
                </button>
              </div>
              <DiscoverContextPanel
                isSearchMode={isSearchMode}
                searchFieldRef={searchFieldRef}
                browseLimit={browseLimit}
                onBrowseLimitChange={onBrowseLimitChange}
                draft={draft}
                onDraftChange={onDraftChange}
                onDietaryToggle={onDietaryToggle}
                onApplyFilters={() => commitDraftToUrl()}
                onResetAll={() => resetSessionFilters(false)}
                searchInput={searchInput}
                onSearchInput={setSearchInput}
                isSearching={isSearching}
                onSearchSubmit={handleSearchSubmit}
                onClearSearch={handleClearSearch}
                persistentDietaryChips={persistentDietaryChips}
              />
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense
      fallback={
        <div>
          <PageHeader
            title="Discover"
            description="Discovery is here when you want curated alternatives to tonight’s default."
          />
          <DiscoverSkeleton />
        </div>
      }
    >
      <DiscoverPageInner />
    </Suspense>
  );
}
