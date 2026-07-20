'use client';

import Link from 'next/link';
import { useEffect, useMemo } from 'react';
import type { Recipe } from '@/lib/types/recipe';
import { useRecipeIngredientShopBridge } from '@/components/recipe/RecipeIngredientShopBridge';
import RecipeShoppingPanel from '@/components/shell/RecipeShoppingPanel';

export type PlannerMealKind = 'breakfast' | 'lunch' | 'dinner';

type PlannerContextPanelProps = {
  dayLabel: string;
  meal: PlannerMealKind;
  recipes: Recipe[];
  currentRecipeId: string;
  currentRecipe: Recipe | null;
  onOpenPicker: () => void;
};

const MEAL_LABEL: Record<PlannerMealKind, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
};

export default function PlannerContextPanel({
  dayLabel,
  meal,
  recipes,
  currentRecipeId,
  currentRecipe,
  onOpenPicker,
}: PlannerContextPanelProps) {
  const { beginRecipeSession, endRecipeSession } = useRecipeIngredientShopBridge();
  const sorted = useMemo(
    () => [...recipes].sort((a, b) => a.title.localeCompare(b.title)),
    [recipes]
  );

  const ingredients = currentRecipe?.recipe_data?.ingredients ?? [];

  useEffect(() => {
    if (!currentRecipeId || !currentRecipe || ingredients.length === 0) {
      endRecipeSession();
      return;
    }
    beginRecipeSession(currentRecipeId);
    return () => {
      endRecipeSession();
    };
  }, [
    beginRecipeSession,
    endRecipeSession,
    currentRecipeId,
    currentRecipe?.id,
    ingredients.length,
  ]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      <div className="shrink-0">
        <h3 className="font-display text-sm font-semibold text-ink">
          {MEAL_LABEL[meal]} · {dayLabel}
        </h3>
        {currentRecipe ? (
          <p className="mt-1 text-xs text-ink-muted leading-relaxed line-clamp-2">
            <span className="font-medium text-ink">{currentRecipe.title}</span>
            {' · '}
            <Link
              href={`/recipes/${currentRecipe.id}`}
              className="text-botanical font-medium hover:underline shrink-0"
            >
              Open recipe
            </Link>
          </p>
        ) : (
          <p className="mt-1 text-xs text-ink-muted leading-relaxed">
            No recipe for this slot yet — pick one below.
          </p>
        )}
      </div>

      <div className="shrink-0 space-y-2 rounded-lg border border-border-subtle bg-paper/50 p-3">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
          Meal picker
        </h4>
        {sorted.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Add recipes from{' '}
            <Link href="/browse/saved" className="text-botanical font-medium underline">
              Saved
            </Link>{' '}
            or{' '}
            <Link href="/my-recipes" className="text-botanical font-medium underline">
              My recipes
            </Link>
            .
          </p>
        ) : (
          <button
            type="button"
            onClick={onOpenPicker}
            className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm font-semibold text-ink hover:bg-soft-blue/40"
          >
            Open recipe picker
          </button>
        )}
      </div>

      {currentRecipeId && currentRecipe && ingredients.length > 0 ? (
        <div className="shrink-0">
          <RecipeShoppingPanel
            embedded
            recipeId={currentRecipeId}
            ingredients={ingredients}
          />
        </div>
      ) : currentRecipeId && currentRecipe ? (
        <p className="text-xs text-ink-muted shrink-0">No ingredients on file for shopping preview.</p>
      ) : null}

      <div className="shrink-0 pt-2 border-t border-border-subtle space-y-2">
        <Link
          href="/browse/discovery?from=plan"
          className="block text-center text-xs font-medium text-botanical hover:underline"
        >
          Browse for more ideas →
        </Link>
      </div>
    </div>
  );
}
