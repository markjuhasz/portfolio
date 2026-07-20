'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TonightRecipe } from './RecommendationBlock';
import type { RecipeStorageRow } from '@/lib/storage/recipe-storage-gaps';
import { rowsMissingForShopping } from '@/lib/storage/recipe-storage-gaps';

export type TonightDirectionPrefs = {
  cuisine: string | null;
  maxPrepTime: number | null;
  priority: 'highProtein' | 'lighter' | 'pantryFirst' | null;
};

type TonightDetailsPanelProps = {
  recipe: TonightRecipe | null;
  adjustChips: readonly string[];
  selectedAdjust: Set<string>;
  onToggleAdjust: (label: string) => void;
  negativeSwipeCount?: number;
  showDirectionQuestions?: boolean;
  directionPrefs?: TonightDirectionPrefs;
  onDirectionChange?: (patch: Partial<TonightDirectionPrefs>) => void;
  onApplyDirection?: () => void;
  onMissingItemsChange?: (items: RecipeStorageRow[]) => void;
};

export default function TonightDetailsPanel({
  recipe,
  adjustChips,
  selectedAdjust,
  onToggleAdjust,
  negativeSwipeCount = 0,
  showDirectionQuestions = false,
  directionPrefs,
  onDirectionChange,
  onApplyDirection,
  onMissingItemsChange,
}: TonightDetailsPanelProps) {
  const [matchRows, setMatchRows] = useState<RecipeStorageRow[] | null>(null);
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);

  const ingredientsPayload = useMemo(() => {
    if (!recipe?.recipe_data?.ingredients?.length) return null;
    return recipe.recipe_data.ingredients.map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit ?? '',
    }));
  }, [recipe]);

  const loadMatch = useCallback(async () => {
    if (!ingredientsPayload?.length) {
      setMatchRows(null);
      setMatchError(null);
      return;
    }
    setMatchLoading(true);
    setMatchError(null);
    setMatchRows(null);
    try {
      const res = await fetch('/api/recipes/storage-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ingredients: ingredientsPayload }),
      });
      const data = (await res.json()) as { ingredients?: RecipeStorageRow[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      setMatchRows(data.ingredients ?? null);
    } catch (e) {
      setMatchRows(null);
      setMatchError(e instanceof Error ? e.message : 'Could not load pantry match');
    } finally {
      setMatchLoading(false);
    }
  }, [ingredientsPayload]);

  useEffect(() => {
    void loadMatch();
  }, [loadMatch]);

  const missing = useMemo(
    () => (matchRows ? rowsMissingForShopping(matchRows) : []),
    [matchRows]
  );

  useEffect(() => {
    if (matchRows == null) return;
    onMissingItemsChange?.(missing);
  }, [matchRows, missing, onMissingItemsChange]);

  const directionControls = (
    <div className="rounded-xl border border-border-subtle bg-white p-4">
      <h3 className="font-display text-sm font-semibold text-ink">Refine the direction</h3>
      <p className="mt-1 text-xs text-ink-muted">
        {showDirectionQuestions
          ? 'A few passes in a row usually means the direction is off.'
          : `${negativeSwipeCount}/4 passes before we ask for a clearer steer.`}
      </p>
      {directionPrefs && onDirectionChange ? (
        <div className="mt-4 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Cuisine</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {['Italian', 'Asian', 'Mexican', 'Mediterranean'].map((cuisine) => (
                <button
                  key={cuisine}
                  type="button"
                  onClick={() =>
                    onDirectionChange({
                      cuisine: directionPrefs.cuisine === cuisine ? null : cuisine,
                    })
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                    directionPrefs.cuisine === cuisine
                      ? 'border-botanical bg-soft-blue/70 text-ink'
                      : 'border-border-subtle bg-paper text-ink-muted hover:bg-soft-blue/50'
                  }`}
                >
                  {cuisine}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Prep time</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[20, 30, 45].map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() =>
                    onDirectionChange({
                      maxPrepTime: directionPrefs.maxPrepTime === minutes ? null : minutes,
                    })
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                    directionPrefs.maxPrepTime === minutes
                      ? 'border-botanical bg-soft-blue/70 text-ink'
                      : 'border-border-subtle bg-paper text-ink-muted hover:bg-soft-blue/50'
                  }`}
                >
                  Under {minutes} min
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Priority</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[
                ['highProtein', 'High protein'],
                ['lighter', 'Lighter'],
                ['pantryFirst', 'Pantry-first'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() =>
                    onDirectionChange({
                      priority: directionPrefs.priority === value ? null : (value as TonightDirectionPrefs['priority']),
                    })
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                    directionPrefs.priority === value
                      ? 'border-botanical bg-soft-blue/70 text-ink'
                      : 'border-border-subtle bg-paper text-ink-muted hover:bg-soft-blue/50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {onApplyDirection ? (
            <button
              type="button"
              onClick={onApplyDirection}
              className="w-full rounded-lg bg-botanical px-4 py-2.5 text-sm font-semibold text-white hover:bg-botanical-hover"
            >
              Update tonight&apos;s picks
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  if (!recipe) {
    return (
      <div className="flex min-h-0 flex-1 flex-col space-y-4 overflow-y-auto text-sm text-ink-muted leading-relaxed">
        <p>Pick a meal to see filters and what you might need from the shop.</p>
        <p className="text-xs">
          Adjustments you choose here will apply once personalization is wired to
          recommendations.
        </p>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink">Adjust tonight</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tonight mood">
            {adjustChips.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onToggleAdjust(c)}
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
        {directionControls}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col space-y-6 overflow-y-auto">
      <div>
        <h3 className="font-display text-sm font-semibold text-ink">Adjust tonight</h3>
        <p className="mt-1 text-xs text-ink-muted">
          Tune how we lean — saved locally until the recommender reads these flags.
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Tonight mood">
          {adjustChips.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onToggleAdjust(c)}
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

      {directionControls}

      <div>
        <h3 className="font-display text-sm font-semibold text-ink">Likely need to grab</h3>
        <p className="mt-1 text-xs text-ink-muted">
          Showing the same missing items used by this card&apos;s storage match.
        </p>
        {matchLoading ? (
          <p className="mt-4 text-xs text-ink-muted" role="status">
            Checking your storage…
          </p>
        ) : matchError ? (
          <div className="mt-4 rounded-lg border border-border-subtle bg-white px-3 py-2 text-xs text-ink-muted">
            <p className="text-terracotta font-medium" role="alert">
              {matchError}
            </p>
            <button
              type="button"
              onClick={() => void loadMatch()}
              className="mt-2 text-botanical font-medium hover:underline"
            >
              Retry
            </button>
          </div>
        ) : missing.length === 0 ? (
          <p className="mt-4 text-xs text-ink-muted">
            Nothing obvious missing for this recipe — you&apos;re in good shape or we
            need more pantry detail.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {missing.map((m) => (
              <li
                key={m.id}
                className="rounded-r-lg border border-border-subtle border-l-4 border-l-botanical bg-white pl-3 pr-2 py-2.5 text-sm text-ink"
              >
                <span className="font-semibold">{m.name}</span>
                {m.shopping_quantity > 0 ? (
                  <span className="text-ink-muted font-normal">
                    {' '}
                    · ~{m.shopping_quantity} {m.shopping_unit}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <Link
          href="/shopping/shop"
          className="mt-4 inline-flex w-full items-center justify-center rounded-lg bg-botanical py-2.5 text-sm font-semibold text-white hover:bg-botanical-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical focus-visible:ring-offset-2"
        >
          Open shopping
        </Link>
      </div>

      <div className="rounded-xl border border-border-subtle bg-soft-blue/30 p-4">
        <h4 className="text-xs font-medium uppercase tracking-wide text-ink-muted">Prep note</h4>
        <p className="mt-2 text-sm text-ink-muted leading-relaxed">
          If tonight&apos;s tight on time, chop vegetables before you start cooking — the
          steps assume mise en place.
        </p>
      </div>
    </div>
  );
}
