'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Recipe } from '@/lib/types/recipe';
import PageHeader from '@/components/shell/PageHeader';
import PlannerHubTabs from '@/components/shell/PlannerHubTabs';
import RecommendationBlock, {
  type TonightRecipe,
} from '@/components/shell/RecommendationBlock';
import GoalSummaryInline from '@/components/shell/GoalSummaryInline';
import TonightDetailsPanel, {
  type TonightDirectionPrefs,
} from '@/components/shell/TonightDetailsPanel';
import { useShell } from '@/lib/shell/context';
import type { DiscoverRecipeAugmentation } from '@/lib/discover/types';
import type { RecipeStorageRow } from '@/lib/storage/recipe-storage-gaps';

type RecipeWithMeta = Recipe &
  DiscoverRecipeAugmentation & {
    uploader_email?: string | null;
    isExternal?: boolean;
    externalProvider?: string;
    availability_at_store?: number;
    low_store_availability?: boolean;
    pantry_coverage?: number;
    low_pantry_availability?: boolean;
  };

type TonightStoredState = {
  recipes: RecipeWithMeta[];
  currentIndex: number;
  rejectedIds: string[];
  completedIds: string[];
  negativeSwipeCount: number;
  showDirectionQuestions: boolean;
  directionPrefs: TonightDirectionPrefs;
  selectedAdjust: string[];
  savedAt: string;
};

function toTonightRecipe(r: RecipeWithMeta, i: number): TonightRecipe {
  const tags: Array<'comfort' | 'novel'> = ['comfort', 'novel', 'comfort'];
  return {
    ...r,
    tag: tags[i % 3],
    pantryCoverage: r.pantry_coverage ?? 0.35 + (i % 4) * 0.12,
    storeFit: (['good', 'mixed', 'specialty'] as const)[i % 3],
  };
}

const ADJUST_CHIPS = ['Under 30 min', 'Cozy', 'High protein', 'Vegetarian'] as const;

const INITIAL_DIRECTION_PREFS: TonightDirectionPrefs = {
  cuisine: null,
  maxPrepTime: null,
  priority: null,
};
const TONIGHT_STATE_KEY = 'wft_tonight_recommendation_state_v1';

function applyDirectionParams(
  params: URLSearchParams,
  prefs: TonightDirectionPrefs,
  selectedAdjust: Set<string>
) {
  if (prefs.cuisine) params.set('cuisine', prefs.cuisine);
  if (prefs.maxPrepTime != null) params.set('maxPrepTime', String(prefs.maxPrepTime));

  if (prefs.priority === 'highProtein' || selectedAdjust.has('High protein')) {
    params.set('highProtein', 'true');
    params.set('minProtein', '25');
  }
  if (prefs.priority === 'lighter') params.set('maxCalories', '550');
  if (prefs.priority === 'pantryFirst') params.set('minPantryCoverage', '0.6');

  if (selectedAdjust.has('Under 30 min') && !params.has('maxPrepTime')) {
    params.set('maxPrepTime', '30');
  }
  if (selectedAdjust.has('Vegetarian')) params.set('vegetarian', 'true');
}

function recipeHref(recipe: TonightRecipe): string {
  if (recipe.isExternal && recipe.externalProvider) {
    const parts = recipe.id.split('-');
    if (parts.length >= 3) {
      const provider = parts[1];
      const externalId = parts.slice(2).join('-');
      return `/recipes/import?source=${encodeURIComponent(provider)}&recipeId=${encodeURIComponent(externalId)}`;
    }
  }

  return `/recipes/${encodeURIComponent(recipe.id)}`;
}

function dedupeIds(ids: string[]): string[] {
  return Array.from(new Set(ids.filter((id) => id.trim().length > 0)));
}

function loadStoredTonightState(): TonightStoredState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TONIGHT_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TonightStoredState>;
    if (!Array.isArray(parsed.recipes) || parsed.recipes.length === 0) return null;
    const currentIndex =
      typeof parsed.currentIndex === 'number' && parsed.currentIndex >= 0
        ? parsed.currentIndex
        : 0;
    if (currentIndex >= parsed.recipes.length) return null;
    return {
      recipes: parsed.recipes as RecipeWithMeta[],
      currentIndex,
      rejectedIds: Array.isArray(parsed.rejectedIds) ? dedupeIds(parsed.rejectedIds) : [],
      completedIds: Array.isArray(parsed.completedIds) ? dedupeIds(parsed.completedIds) : [],
      negativeSwipeCount:
        typeof parsed.negativeSwipeCount === 'number' ? parsed.negativeSwipeCount : 0,
      showDirectionQuestions: Boolean(parsed.showDirectionQuestions),
      directionPrefs: {
        cuisine: parsed.directionPrefs?.cuisine ?? null,
        maxPrepTime: parsed.directionPrefs?.maxPrepTime ?? null,
        priority: parsed.directionPrefs?.priority ?? null,
      },
      selectedAdjust: Array.isArray(parsed.selectedAdjust)
        ? parsed.selectedAdjust.filter((value): value is string => typeof value === 'string')
        : [],
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function saveStoredTonightState(state: Omit<TonightStoredState, 'savedAt'>): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    TONIGHT_STATE_KEY,
    JSON.stringify({
      ...state,
      rejectedIds: dedupeIds(state.rejectedIds),
      completedIds: dedupeIds(state.completedIds),
      savedAt: new Date().toISOString(),
    })
  );
}

async function loadServerCompletedRecipeIds(): Promise<string[]> {
  try {
    const res = await fetch('/api/recipes/tonight-decision', {
      credentials: 'include',
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { completedRecipeIds?: unknown };
    return Array.isArray(data.completedRecipeIds)
      ? dedupeIds(data.completedRecipeIds.filter((id): id is string => typeof id === 'string'))
      : [];
  } catch {
    return [];
  }
}

export default function BrowseTonightPage() {
  const router = useRouter();
  const { setUtility } = useShell();
  const [recipes, setRecipes] = useState<RecipeWithMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedAdjust, setSelectedAdjust] = useState<Set<string>>(() => new Set());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [rejectedIds, setRejectedIds] = useState<string[]>([]);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [negativeSwipeCount, setNegativeSwipeCount] = useState(0);
  const [showDirectionQuestions, setShowDirectionQuestions] = useState(false);
  const [directionPrefs, setDirectionPrefs] =
    useState<TonightDirectionPrefs>(INITIAL_DIRECTION_PREFS);
  const [currentMissingItems, setCurrentMissingItems] = useState<RecipeStorageRow[] | null>(null);
  const hasLoaded = useRef(false);
  const hasHydratedStoredState = useRef(false);

  const toggleAdjust = useCallback((label: string) => {
    setSelectedAdjust((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }, []);

  const loadRecipes = useCallback(async (opts?: { append?: boolean; excludeIds?: string[] }) => {
    setLoadError(null);
    const append = Boolean(opts?.append);
    if (!append) setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '12' });
      applyDirectionParams(params, directionPrefs, selectedAdjust);
      const excludeIds = opts?.excludeIds ?? dedupeIds([...rejectedIds, ...completedIds]);
      if (excludeIds.length > 0) params.set('exclude_ids', excludeIds.join(','));

      const res = await fetch(`/api/recipes/discover?${params}`, { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Discover failed: ${res.status}`);
      }
      const list = (data.recipes || []).map((recipe: Record<string, unknown>) => ({
        ...recipe,
        id:
          (recipe.id as string) ||
          `external-${recipe.provider}-${Date.now()}-${Math.random()}`,
        user_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        uploader_email: null,
        isExternal: true,
        externalProvider: recipe.provider,
      })) as RecipeWithMeta[];
      if (append) {
        setRecipes((prev) => {
          const seen = new Set(prev.map((r) => r.id));
          const next = [...prev];
          for (const recipe of list) {
            if (!seen.has(recipe.id)) {
              seen.add(recipe.id);
              next.push(recipe);
            }
          }
          return next;
        });
      } else {
        setRecipes(list);
        setCurrentIndex(0);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      setLoadError(message);
      if (!append) setRecipes([]);
    } finally {
      setLoading(false);
    }
  }, [completedIds, directionPrefs, rejectedIds, selectedAdjust]);

  useEffect(() => {
    if (!hasLoaded.current) {
      hasLoaded.current = true;
      const stored = loadStoredTonightState();
      if (stored) {
        setRecipes(stored.recipes);
        setCurrentIndex(stored.currentIndex);
        setRejectedIds(stored.rejectedIds);
        setCompletedIds(stored.completedIds);
        setNegativeSwipeCount(stored.negativeSwipeCount);
        setShowDirectionQuestions(stored.showDirectionQuestions);
        setDirectionPrefs(stored.directionPrefs);
        setSelectedAdjust(new Set(stored.selectedAdjust));
        setLoading(false);
        hasHydratedStoredState.current = true;
        return;
      }
      hasHydratedStoredState.current = true;
      void (async () => {
        const serverCompletedIds = await loadServerCompletedRecipeIds();
        if (serverCompletedIds.length > 0) setCompletedIds(serverCompletedIds);
        await loadRecipes({ excludeIds: serverCompletedIds });
      })();
    }
  }, [loadRecipes]);

  useEffect(() => {
    if (!hasHydratedStoredState.current || loading || recipes.length === 0) return;
    saveStoredTonightState({
      recipes,
      currentIndex,
      rejectedIds,
      completedIds,
      negativeSwipeCount,
      showDirectionQuestions,
      directionPrefs,
      selectedAdjust: [...selectedAdjust],
    });
  }, [
    completedIds,
    currentIndex,
    directionPrefs,
    loading,
    negativeSwipeCount,
    recipes,
    rejectedIds,
    selectedAdjust,
    showDirectionQuestions,
  ]);

  const primary = recipes[currentIndex];
  const primaryTonight = primary ? toTonightRecipe(primary, currentIndex) : null;

  const updateDirectionPrefs = useCallback((patch: Partial<TonightDirectionPrefs>) => {
    setDirectionPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const applyDirection = useCallback(() => {
    setShowDirectionQuestions(false);
    setCurrentMissingItems(null);
    void loadRecipes({ append: false, excludeIds: dedupeIds([...rejectedIds, ...completedIds]) });
  }, [completedIds, loadRecipes, rejectedIds]);

  const handlePass = useCallback(() => {
    if (!primary) return;

    const nextRejected = dedupeIds([...rejectedIds, primary.id]);
    const nextIndex = currentIndex + 1;
    const nextCount = negativeSwipeCount + 1;

    setRejectedIds(nextRejected);
    setCurrentIndex(nextIndex);
    setNegativeSwipeCount(nextCount);
    setCurrentMissingItems(null);

    if (nextCount % 4 === 0) {
      setShowDirectionQuestions(true);
    }

    if (nextIndex >= recipes.length - 3) {
      void loadRecipes({
        append: true,
        excludeIds: dedupeIds([...nextRejected, ...completedIds]),
      });
    }
  }, [
    completedIds,
    currentIndex,
    loadRecipes,
    negativeSwipeCount,
    primary,
    recipes.length,
    rejectedIds,
  ]);

  const handleChoose = useCallback(
    async (recipe: TonightRecipe) => {
      const nextCompleted = dedupeIds([...completedIds, recipe.id]);
      const nextIndex = currentIndex + 1;
      setCompletedIds(nextCompleted);
      setCurrentIndex(nextIndex);
      setCurrentMissingItems(null);
      saveStoredTonightState({
        recipes,
        currentIndex: nextIndex,
        rejectedIds,
        completedIds: nextCompleted,
        negativeSwipeCount,
        showDirectionQuestions,
        directionPrefs,
        selectedAdjust: [...selectedAdjust],
      });

      try {
        await fetch('/api/recipes/tonight-decision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            recipe_id: recipe.id,
            decision: 'like',
            title: recipe.title,
            cuisine: recipe.cuisine,
            completed: true,
            ingredients:
              recipe.recipe_data?.ingredients?.map((ingredient) => ingredient.name) ?? [],
          }),
        });
      } catch (error) {
        console.error('Could not save tonight decision:', error);
      } finally {
        router.push(recipeHref(recipe));
      }
    },
    [
      completedIds,
      currentIndex,
      directionPrefs,
      negativeSwipeCount,
      recipes,
      rejectedIds,
      router,
      selectedAdjust,
      showDirectionQuestions,
    ]
  );

  useEffect(() => {
    const panelProps = {
      adjustChips: ADJUST_CHIPS,
      selectedAdjust,
      onToggleAdjust: toggleAdjust,
      negativeSwipeCount: negativeSwipeCount % 4,
      showDirectionQuestions,
      directionPrefs,
      onDirectionChange: updateDirectionPrefs,
      onApplyDirection: applyDirection,
      onMissingItemsChange: setCurrentMissingItems,
    };
    if (!primary) {
      setUtility(<TonightDetailsPanel recipe={null} {...panelProps} />);
      return () => setUtility(null);
    }
    setUtility(
      <TonightDetailsPanel recipe={toTonightRecipe(primary, currentIndex)} {...panelProps} />
    );
    return () => setUtility(null);
  }, [
    setUtility,
    primary,
    currentIndex,
    selectedAdjust,
    toggleAdjust,
    negativeSwipeCount,
    showDirectionQuestions,
    directionPrefs,
    updateDirectionPrefs,
    applyDirection,
  ]);

  return (
    <div className="max-w-5xl mx-auto">
      <PlannerHubTabs />
      <PageHeader
        title="Tonight"
        description="One suggestion to start — tuned to your fridge, your store, and a gentle nutrition posture. Browse more only when you want it."
        action={
          <Link
            href="/browse/discovery?from=tonight"
            className="inline-flex rounded-lg border border-border-subtle px-4 py-2 text-sm font-medium text-ink hover:bg-black/[0.04] transition-colors"
          >
            Browse recipes
          </Link>
        }
      />

      <div className="mb-8 space-y-4">
        <div className="xl:hidden space-y-4">
          <p className="text-sm font-medium text-ink">Adjust tonight</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tonight mood">
            {ADJUST_CHIPS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => toggleAdjust(c)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical ${
                  selectedAdjust.has(c)
                    ? 'border-botanical bg-soft-blue/70 text-ink'
                    : 'border-border-subtle bg-white text-ink hover:bg-soft-blue/50'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <GoalSummaryInline />
      </div>

      {loading ? (
        <RecommendationBlock
          primary={{} as TonightRecipe}
          loading
        />
      ) : loadError || !primaryTonight ? (
        <div
          className="rounded-2xl border border-border-subtle bg-white p-10 text-center"
          role="status"
        >
          {loadError ? (
            <p className="text-sm text-terracotta mb-2" role="alert">
              {loadError}
            </p>
          ) : null}
          <p className="text-ink-muted text-sm mb-6 leading-relaxed">
            We couldn&apos;t line up picks yet. Try refreshing or browse the
            collection.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => loadRecipes()}
              className="rounded-lg bg-botanical px-5 py-2.5 text-sm font-semibold text-white hover:bg-botanical-hover"
            >
              Try again
            </button>
            <Link
              href="/browse/discovery?from=tonight"
              className="rounded-lg border border-border-subtle px-5 py-2.5 text-sm font-medium text-ink hover:bg-black/[0.04]"
            >
              Open browse
            </Link>
          </div>
        </div>
      ) : (
        <RecommendationBlock
          primary={primaryTonight}
          negativeSwipeCount={negativeSwipeCount % 4}
          showDirectionQuestions={showDirectionQuestions}
          directionPrefs={directionPrefs}
          missingCountOverride={currentMissingItems?.length ?? null}
          onPass={handlePass}
          onChoose={handleChoose}
          onDirectionChange={updateDirectionPrefs}
          onApplyDirection={applyDirection}
        />
      )}

      <section className="mt-14 pt-10 border-t border-border-subtle">
        <h2 className="font-display text-lg font-semibold text-ink mb-2">
          After you eat
        </h2>
        <p className="text-sm text-ink-muted mb-4 max-w-lg leading-relaxed">
          Quick signals help tomorrow feel more &quot;you&quot; — no guilt, just
          direction.
        </p>
        <div className="flex flex-wrap gap-2">
          {['Loved it', 'Not tonight', 'Too much effort'].map((label) => (
            <button
              key={label}
              type="button"
              className="rounded-full bg-soft-blue/60 px-4 py-2 text-sm font-medium text-ink hover:bg-soft-blue transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical"
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
