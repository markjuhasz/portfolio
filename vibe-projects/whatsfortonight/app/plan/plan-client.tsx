'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  addDays,
  format,
  startOfToday,
  startOfWeek,
  isSameDay,
} from 'date-fns';
import PageHeader from '@/components/shell/PageHeader';
import PlannerHubTabs from '@/components/shell/PlannerHubTabs';
import PlannerContextPanel, {
  type PlannerMealKind,
} from '@/components/shell/PlannerContextPanel';
import { useShell } from '@/lib/shell/context';
import {
  getPlannerMealSlotPreferences,
  getSelectedStore,
  subscribePreferencesChanged,
} from '@/lib/app-preferences';
import type { Recipe } from '@/lib/types/recipe';

const UUID_RE = /^[0-9a-f-]{36}$/i;

type MealsJson = {
  monday?: string | null;
  tuesday?: string | null;
  wednesday?: string | null;
  thursday?: string | null;
  friday?: string | null;
  saturday?: string | null;
  sunday?: string | null;
  rolling_recipes?: string[];
  rolling_breakfast?: string[];
  rolling_lunch?: string[];
};

const WEEK_KEYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

function dateToWeekKey(d: Date): (typeof WEEK_KEYS)[number] {
  return WEEK_KEYS[d.getDay()];
}

function emptyMealsJson(): MealsJson {
  return {
    monday: null,
    tuesday: null,
    wednesday: null,
    thursday: null,
    friday: null,
    saturday: null,
    sunday: null,
  };
}

function buildRollingSlots(
  meals: MealsJson | undefined,
  dayCount: number,
  startFromToday: Date,
  fallbackRecipes: Recipe[]
): string[] {
  if (meals?.rolling_recipes?.length === dayCount) {
    return meals.rolling_recipes.map((id) =>
      typeof id === 'string' && UUID_RE.test(id) ? id : ''
    );
  }
  const out: string[] = [];
  for (let i = 0; i < dayCount; i++) {
    const d = addDays(startFromToday, i);
    const key = dateToWeekKey(d);
    const raw = meals?.[key as keyof MealsJson];
    let id = '';
    if (typeof raw === 'string' && UUID_RE.test(raw)) {
      id = raw;
    } else if (fallbackRecipes.length) {
      id = fallbackRecipes[i % fallbackRecipes.length].id;
    }
    out.push(id);
  }
  return out;
}

/** Optional meal slot arrays (parallel to rolling_recipes / day indices). */
function buildRollingOptionalMeal(
  meals: MealsJson | undefined,
  dayCount: number,
  key: 'rolling_breakfast' | 'rolling_lunch'
): string[] {
  const raw = meals?.[key];
  if (Array.isArray(raw) && raw.length === dayCount) {
    return raw.map((id) => (typeof id === 'string' && UUID_RE.test(id) ? id : ''));
  }
  return Array(dayCount).fill('');
}

export default function PlanClient() {
  const { setUtility } = useShell();
  const searchParams = useSearchParams();
  const router = useRouter();
  const rangeParam = searchParams.get('range');
  const [weekly, setWeekly] = useState(rangeParam === '7');

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [mealPlan, setMealPlan] = useState<{
    id: string;
    week_start_date: string;
    meals_json: MealsJson;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [mealSlotPrefs, setMealSlotPrefs] = useState(() =>
    getPlannerMealSlotPreferences()
  );
  const [selectedSlot, setSelectedSlot] = useState<{
    dayIndex: number;
    meal: PlannerMealKind;
  }>({ dayIndex: 0, meal: mealSlotPrefs.defaultMeal });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const weekStartMonday = useMemo(
    () => format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd'),
    []
  );

  const days = useMemo(() => {
    const start = startOfToday();
    const n = weekly ? 7 : 3;
    return Array.from({ length: n }, (_, i) => addDays(start, i));
  }, [weekly]);

  const dayCount = weekly ? 7 : 3;
  const visibleMeals = mealSlotPrefs.enabledMeals.length
    ? mealSlotPrefs.enabledMeals
    : (['breakfast', 'lunch', 'dinner'] as PlannerMealKind[]);

  const persistRolling = useCallback(
    async (
      dinner: string[],
      breakfast: string[],
      lunch: string[],
      slotCount: number = dayCount
    ) => {
      setSaveError(null);
      if (!recipes.length) {
        setSaveError('Add at least one recipe (Saved / My recipes) to plan meals.');
        return;
      }
      const pad = (arr: string[]) => {
        const out = [...arr];
        while (out.length < slotCount) out.push('');
        return out.slice(0, slotCount);
      };
      const d = pad(dinner).map((id) => (UUID_RE.test(id) ? id : ''));
      const b = pad(breakfast).map((id) => (UUID_RE.test(id) ? id : ''));
      const l = pad(lunch).map((id) => (UUID_RE.test(id) ? id : ''));

      const res = await fetch('/api/meal-plans', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          week_start_date: weekStartMonday,
          meals_json: {
            ...emptyMealsJson(),
            rolling_recipes: d,
            rolling_breakfast: b,
            rolling_lunch: l,
          },
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setSaveError(j.error || 'Could not save plan');
        return;
      }
      const row = await res.json();
      setMealPlan({
        id: String(row.id),
        week_start_date: String(row.week_start_date),
        meals_json: (row.meals_json || {}) as MealsJson,
      });
    },
    [weekStartMonday, dayCount, recipes]
  );

  useEffect(() => {
    setWeekly(rangeParam === '7');
  }, [rangeParam]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setAuthRequired(false);
      try {
        const storeId = getSelectedStore().storeId;
        const myRecipesQs = new URLSearchParams({ type: 'all' });
        if (storeId) myRecipesQs.set('store_id', storeId);
        const [planRes, recipesRes] = await Promise.all([
          fetch('/api/meal-plans', { credentials: 'include' }),
          fetch(`/api/recipes/my-recipes?${myRecipesQs.toString()}`, {
            credentials: 'include',
          }),
        ]);
        if (cancelled) return;
        if (planRes.status === 401 || recipesRes.status === 401) {
          setAuthRequired(true);
          setLoading(false);
          return;
        }
        const planData = await planRes.json().catch(() => ({}));
        const recipesData = await recipesRes.json().catch(() => ({}));
        const list = (recipesData.recipes || []) as Recipe[];
        setRecipes(list);

        let mp = planData.meal_plan as
          | { id: string; week_start_date: string; meals_json: MealsJson }
          | null
          | undefined;

        const n = rangeParam === '7' ? 7 : 3;
        if (!mp && list.length > 0) {
          const rolling = Array.from({ length: n }, (_, i) => list[i % list.length].id);
          const emptyBL = Array(n).fill('');
          const res = await fetch('/api/meal-plans', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              week_start_date: weekStartMonday,
              meals_json: {
                ...emptyMealsJson(),
                rolling_recipes: rolling,
                rolling_breakfast: emptyBL,
                rolling_lunch: emptyBL,
              },
            }),
          });
          if (res.ok) {
            const row = await res.json();
            mp = {
              id: String(row.id),
              week_start_date: String(row.week_start_date),
              meals_json: (row.meals_json || {}) as MealsJson,
            };
          }
        }
        if (mp) {
          setMealPlan(mp);
        }
      } catch {
        setSaveError('Failed to load planner');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [weekStartMonday, rangeParam]);

  const recipeById = useMemo(() => {
    const m = new Map<string, Recipe>();
    for (const r of recipes) m.set(r.id, r);
    return m;
  }, [recipes]);

  const dinnerSlotIds = useMemo(() => {
    if (!mealPlan?.meals_json) {
      return recipes.length
        ? Array.from({ length: dayCount }, (_, i) => recipes[i % recipes.length].id)
        : Array(dayCount).fill('');
    }
    return buildRollingSlots(
      mealPlan.meals_json,
      dayCount,
      startOfToday(),
      recipes
    );
  }, [mealPlan, dayCount, recipes]);

  const breakfastSlotIds = useMemo(
    () =>
      mealPlan?.meals_json
        ? buildRollingOptionalMeal(mealPlan.meals_json, dayCount, 'rolling_breakfast')
        : Array(dayCount).fill(''),
    [mealPlan, dayCount]
  );

  const lunchSlotIds = useMemo(
    () =>
      mealPlan?.meals_json
        ? buildRollingOptionalMeal(mealPlan.meals_json, dayCount, 'rolling_lunch')
        : Array(dayCount).fill(''),
    [mealPlan, dayCount]
  );

  const setRange = useCallback(
    async (nextWeekly: boolean) => {
      const q = new URLSearchParams(searchParams.toString());
      if (nextWeekly) q.set('range', '7');
      else q.delete('range');
      router.replace(`/plan${q.toString() ? `?${q}` : ''}`, { scroll: false });
      setWeekly(nextWeekly);
      const n = nextWeekly ? 7 : 3;
      if (!recipes.length) return;
      const d = dinnerSlotIds;
      const b = breakfastSlotIds;
      const l = lunchSlotIds;
      const nextD = Array.from({ length: n }, (_, i) => {
        const x = d[i];
        if (x && UUID_RE.test(x)) return x;
        return recipes[i % recipes.length].id;
      });
      const nextB = Array.from({ length: n }, (_, i) =>
        b[i] && UUID_RE.test(b[i]) ? b[i] : ''
      );
      const nextL = Array.from({ length: n }, (_, i) =>
        l[i] && UUID_RE.test(l[i]) ? l[i] : ''
      );
      await persistRolling(nextD, nextB, nextL, n);
    },
    [
      searchParams,
      router,
      recipes,
      dinnerSlotIds,
      breakfastSlotIds,
      lunchSlotIds,
      persistRolling,
    ]
  );

  const setSlotRecipe = useCallback(
    (dayIndex: number, meal: PlannerMealKind, recipeId: string) => {
      const d = [...dinnerSlotIds];
      const b = [...breakfastSlotIds];
      const l = [...lunchSlotIds];
      if (meal === 'breakfast') b[dayIndex] = recipeId;
      else if (meal === 'lunch') l[dayIndex] = recipeId;
      else d[dayIndex] = recipeId;
      void persistRolling(d, b, l);
    },
    [dinnerSlotIds, breakfastSlotIds, lunchSlotIds, persistRolling]
  );

  useEffect(() => {
    const syncPrefs = () => setMealSlotPrefs(getPlannerMealSlotPreferences());
    syncPrefs();
    return subscribePreferencesChanged(syncPrefs);
  }, []);

  useEffect(() => {
    setSelectedSlot((prev) =>
      prev.dayIndex >= dayCount
        ? { ...prev, dayIndex: Math.max(0, dayCount - 1) }
        : prev
    );
  }, [dayCount]);

  useEffect(() => {
    setSelectedSlot((prev) => {
      const fallbackMeal = visibleMeals.includes(mealSlotPrefs.defaultMeal)
        ? mealSlotPrefs.defaultMeal
        : visibleMeals[0] ?? 'dinner';
      if (visibleMeals.includes(prev.meal)) return prev;
      return { ...prev, meal: fallbackMeal };
    });
  }, [visibleMeals, mealSlotPrefs.defaultMeal]);

  useEffect(() => {
    const day = days[selectedSlot.dayIndex];
    const dayLabel = day ? format(day, 'EEEE MMM d') : 'This day';
    const slotId =
      selectedSlot.meal === 'breakfast'
        ? breakfastSlotIds[selectedSlot.dayIndex]
        : selectedSlot.meal === 'lunch'
          ? lunchSlotIds[selectedSlot.dayIndex]
          : dinnerSlotIds[selectedSlot.dayIndex];
    const currentRecipeId = slotId && UUID_RE.test(slotId) ? slotId : '';
    const currentRecipe = currentRecipeId ? recipeById.get(currentRecipeId) ?? null : null;

    setUtility(
      <PlannerContextPanel
        dayLabel={dayLabel}
        meal={selectedSlot.meal}
        recipes={recipes}
        currentRecipeId={currentRecipeId}
        currentRecipe={currentRecipe}
        onOpenPicker={() => {
          setPickerOpen(true);
          setPickerQuery('');
        }}
      />
    );
    return () => setUtility(null);
  }, [
    setUtility,
    selectedSlot,
    recipes,
    days,
    breakfastSlotIds,
    lunchSlotIds,
    dinnerSlotIds,
    recipeById,
    setSlotRecipe,
  ]);

  return (
    <div className="max-w-6xl mx-auto">
      <PlannerHubTabs />
      <PageHeader
        title="Planner"
        description="Plan three days by default — expand to a week when life calls for it. Use slot settings to show only meals you care about."
        action={
          <button
            type="button"
            onClick={() => void setRange(!weekly)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical ${
              weekly
                ? 'bg-botanical text-white hover:bg-botanical-hover'
                : 'border border-border-subtle text-ink hover:bg-black/[0.04]'
            }`}
          >
            {weekly ? 'Using 7 days' : 'Show 7 days'}
          </button>
        }
      />

      {authRequired ? (
        <p className="mb-6 text-sm text-ink-muted rounded-lg border border-border-subtle px-4 py-3">
          <Link href="/login" className="font-medium text-botanical underline">
            Sign in
          </Link>{' '}
          to save your meal plan and use the shopping list.
        </p>
      ) : null}

      {loading ? (
        <p className="mb-6 text-sm text-ink-muted">Loading your plan…</p>
      ) : null}

      {saveError ? (
        <p className="mb-6 text-sm text-red-700 rounded-lg border border-red-200 bg-red-50 px-4 py-3">
          {saveError}
        </p>
      ) : null}

      {!authRequired && !loading && recipes.length === 0 ? (
        <p className="mb-6 text-sm text-ink-muted rounded-lg border border-border-subtle px-4 py-3">
          No recipes yet.{' '}
          <Link href="/browse/saved" className="font-medium text-botanical underline">
            Save recipes
          </Link>{' '}
          or{' '}
          <Link href="/my-recipes" className="font-medium text-botanical underline">
            add your own
          </Link>{' '}
          — we&apos;ll fill the planner from them automatically.
        </p>
      ) : null}

      <div
        className={`grid gap-4 ${
          weekly
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7'
            : 'grid-cols-1 md:grid-cols-3'
        }`}
      >
        {days.map((day, idx) => {
          const bid = breakfastSlotIds[idx];
          const lid = lunchSlotIds[idx];
          const did = dinnerSlotIds[idx];
          const rb = bid && UUID_RE.test(bid) ? recipeById.get(bid) : undefined;
          const rl = lid && UUID_RE.test(lid) ? recipeById.get(lid) : undefined;
          const rd = did && UUID_RE.test(did) ? recipeById.get(did) : undefined;
          return (
            <DayColumn
              key={day.toISOString()}
              dayIndex={idx}
              day={day}
              slots={{
                breakfast: { recipeId: bid && UUID_RE.test(bid) ? bid : '', title: rb?.title },
                lunch: { recipeId: lid && UUID_RE.test(lid) ? lid : '', title: rl?.title },
                dinner: { recipeId: did && UUID_RE.test(did) ? did : '', title: rd?.title },
              }}
              showToday={isSameDay(day, startOfToday())}
              visibleMeals={visibleMeals}
              selectedSlot={selectedSlot}
              onSelectSlot={(meal) => {
                setSelectedSlot({ dayIndex: idx, meal });
                setPickerOpen(true);
                setPickerQuery('');
              }}
            />
          );
        })}
      </div>
      <MealPickerModal
        open={pickerOpen}
        query={pickerQuery}
        onQueryChange={setPickerQuery}
        dayLabel={days[selectedSlot.dayIndex] ? format(days[selectedSlot.dayIndex], 'EEEE MMM d') : 'This day'}
        meal={selectedSlot.meal}
        recipes={recipes}
        currentRecipeId={
          selectedSlot.meal === 'breakfast'
            ? breakfastSlotIds[selectedSlot.dayIndex] ?? ''
            : selectedSlot.meal === 'lunch'
              ? lunchSlotIds[selectedSlot.dayIndex] ?? ''
              : dinnerSlotIds[selectedSlot.dayIndex] ?? ''
        }
        onClose={() => setPickerOpen(false)}
        onPick={(id) => {
          setSlotRecipe(selectedSlot.dayIndex, selectedSlot.meal, id);
          setPickerOpen(false);
        }}
      />
    </div>
  );
}

function DayColumn({
  dayIndex,
  day,
  slots,
  showToday,
  visibleMeals,
  selectedSlot,
  onSelectSlot,
}: {
  dayIndex: number;
  day: Date;
  slots: Record<
    PlannerMealKind,
    { recipeId: string; title: string | undefined }
  >;
  showToday: boolean;
  visibleMeals: PlannerMealKind[];
  selectedSlot: { dayIndex: number; meal: PlannerMealKind };
  onSelectSlot: (meal: PlannerMealKind) => void;
}) {
  return (
    <section
      className="flex flex-col min-h-[10rem] rounded-xl border border-border-subtle bg-white overflow-hidden"
      aria-label={format(day, 'EEEE MMM d')}
    >
      <header className="sticky top-0 z-10 bg-soft-blue/50 px-3 py-2 border-b border-border-subtle">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
          {showToday ? 'Today' : format(day, 'EEEE')}
        </p>
        <p className="text-sm font-semibold text-ink">{format(day, 'MMM d')}</p>
      </header>
      <div className="p-2 flex-1 flex flex-col min-w-0 gap-2">
        {visibleMeals.map((meal) => {
          const selected =
            selectedSlot.dayIndex === dayIndex && selectedSlot.meal === meal;
          const label =
            meal === 'breakfast' ? 'Breakfast' : meal === 'lunch' ? 'Lunch' : 'Dinner';
          const { recipeId, title } = slots[meal];
          const displayTitle = title?.trim() || 'Not set';
          return (
            <div
              key={meal}
              className={`rounded-lg border transition-colors ${
                selected
                  ? 'border-botanical bg-soft-blue/70 ring-1 ring-botanical/30'
                  : 'border-border-subtle bg-paper'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectSlot(meal)}
                className="w-full text-left p-2.5 hover:bg-black/[0.03] rounded-t-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-botanical"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                  {label}
                </p>
                <p className="mt-1 text-sm font-semibold text-ink line-clamp-3 leading-snug">
                  {displayTitle}
                </p>
              </button>
              <div className="px-2.5 pb-2 flex items-center justify-between gap-2">
                {recipeId ? (
                  <Link
                    href={`/recipes/${recipeId}`}
                    className="text-[11px] font-medium text-botanical hover:underline"
                  >
                    View recipe →
                  </Link>
                ) : (
                  <span className="text-[11px] text-ink-muted">Not assigned yet</span>
                )}
                <button
                  type="button"
                  onClick={() => onSelectSlot(meal)}
                  className="rounded-md border border-border-subtle px-2 py-1 text-[11px] font-medium text-ink hover:bg-soft-blue/40"
                >
                  Pick
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MealPickerModal({
  open,
  query,
  onQueryChange,
  dayLabel,
  meal,
  recipes,
  currentRecipeId,
  onClose,
  onPick,
}: {
  open: boolean;
  query: string;
  onQueryChange: (next: string) => void;
  dayLabel: string;
  meal: PlannerMealKind;
  recipes: Recipe[];
  currentRecipeId: string;
  onClose: () => void;
  onPick: (recipeId: string) => void;
}) {
  const sorted = useMemo(
    () => [...recipes].sort((a, b) => a.title.localeCompare(b.title)),
    [recipes]
  );
  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => (q ? sorted.filter((r) => r.title.toLowerCase().includes(q)) : sorted),
    [q, sorted]
  );
  const recent = useMemo(() => sorted.slice(0, 6), [sorted]);
  const mealLabel = meal === 'breakfast' ? 'Breakfast' : meal === 'lunch' ? 'Lunch' : 'Dinner';

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meal-picker-title"
    >
      <div className="w-full max-h-[92vh] overflow-hidden rounded-t-2xl border border-border-subtle bg-white shadow-xl sm:max-w-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
          <div>
            <h2 id="meal-picker-title" className="font-display text-base font-semibold text-ink">
              Pick a recipe
            </h2>
            <p className="text-xs text-ink-muted">
              {mealLabel} · {dayLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-black/[0.04] hover:text-ink"
          >
            Close
          </button>
        </div>
        <div className="space-y-3 p-4">
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            className="w-full rounded-lg border border-border-subtle bg-paper px-3 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical"
            placeholder="Search saved recipes"
            autoFocus
          />
          {!q && recent.length > 0 ? (
            <div className="rounded-lg border border-border-subtle bg-paper/40 p-2">
              <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Quick picks
              </p>
              <div className="flex flex-wrap gap-2">
                {recent.map((r) => (
                  <button
                    key={`quick-${r.id}`}
                    type="button"
                    onClick={() => onPick(r.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                      r.id === currentRecipeId
                        ? 'border-botanical bg-soft-blue/70 text-ink'
                        : 'border-border-subtle bg-white text-ink hover:bg-soft-blue/40'
                    }`}
                  >
                    {r.title}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="max-h-[52vh] overflow-y-auto rounded-lg border border-border-subtle">
            {filtered.length === 0 ? (
              <p className="px-3 py-3 text-sm text-ink-muted">No recipes match this search.</p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {filtered.map((r) => {
                  const active = r.id === currentRecipeId;
                  return (
                    <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onPick(r.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="line-clamp-2 text-sm font-medium text-ink">{r.title}</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPick(r.id)}
                        className={`shrink-0 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                          active
                            ? 'border-botanical bg-soft-blue/70 text-ink'
                            : 'border-border-subtle text-ink hover:bg-soft-blue/40'
                        }`}
                      >
                        {active ? 'Selected' : 'Choose'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
