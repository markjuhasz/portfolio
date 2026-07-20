'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Recipe } from '@/lib/types/recipe';
import PortionAdjuster from './PortionAdjuster';
import RecipeTabs from './RecipeTabs';
import IngredientsList from './IngredientsList';
import InstructionsList from './InstructionsList';
import RecipeActions from './RecipeActions';
import { MeasurementPreferencesProvider } from '@/components/measurements/MeasurementPreferencesContext';
import RecipeDetailUtilityHost from './RecipeDetailUtilityHost';
import Link from 'next/link';
import { isDatabaseRecipeId } from '@/lib/recipes/recipe-id';
import {
  scaleIngredients,
  scaleInstructions,
} from '@/lib/utils/portion-calculator';

interface RecipeDetailProps {
  recipe: Recipe;
  canManageRecipe?: boolean;
}

function isSourceInstructionPlaceholder(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return (
    normalized.includes('follow the recipe instructions from the source') ||
    normalized.includes('follow the original recipe instructions from the source') ||
    normalized.includes('follow source url instructions')
  );
}

export default function RecipeDetail({ recipe, canManageRecipe = false }: RecipeDetailProps) {
  const router = useRouter();
  const [currentRecipe, setCurrentRecipe] = useState(recipe);
  const [currentServings, setCurrentServings] = useState(recipe.base_servings);
  const [activeTab, setActiveTab] = useState<'ingredients' | 'instructions'>(
    'ingredients'
  );
  const [isFetchingInstructions, setIsFetchingInstructions] = useState(false);
  const [instructionFetchError, setInstructionFetchError] = useState<string | null>(null);
  const [hideInstructionQuantities, setHideInstructionQuantities] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [ingredientLanguage, setIngredientLanguage] = useState<'en' | 'hu'>('hu');

  useEffect(() => {
    setCurrentServings(currentRecipe.base_servings);
  }, [currentRecipe.base_servings]);

  useEffect(() => {
    try {
      const v = localStorage.getItem(
        `recipe-${currentRecipe.id}-hide-instruction-qty`
      );
      setHideInstructionQuantities(v === '1');
    } catch {
      setHideInstructionQuantities(false);
    }
  }, [currentRecipe.id]);

  const scaledIngredients = scaleIngredients(
    currentRecipe.recipe_data.ingredients,
    currentRecipe.base_servings,
    currentServings
  );
  const hasHungarianIngredientLabels = scaledIngredients.some((ingredient) => {
    const alias = ingredient.name_alias?.trim();
    if (alias && alias.length > 0 && alias !== ingredient.name.trim()) return true;
    const legacyHu = ingredient.name_hu?.trim();
    if (legacyHu && legacyHu.length > 0 && legacyHu !== ingredient.name.trim()) return true;
    return false;
  });

  const scaledInstructions = scaleInstructions(
    currentRecipe.recipe_data.instructions.detailed,
    currentRecipe.base_servings,
    currentServings
  );

  const hasMeaningfulInstructions = scaledInstructions.some((step) => {
    const text = step.text.trim();
    return text && !isSourceInstructionPlaceholder(text);
  });

  const canFetchInstructions =
    isDatabaseRecipeId(currentRecipe.id) &&
    Boolean(currentRecipe.source_url) &&
    !hasMeaningfulInstructions;

  const handleFetchInstructions = useCallback(async () => {
    if (!canFetchInstructions || !currentRecipe.source_url) return;
    setInstructionFetchError(null);
    setIsFetchingInstructions(true);
    try {
      const processedRes = await fetch('/api/recipes/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          input: currentRecipe.source_url,
          allowUrl: true,
        }),
      });
      const processedJson = await processedRes.json();
      if (!processedRes.ok) {
        throw new Error(processedJson.error || 'Failed to parse source recipe');
      }

      const applyRes = await fetch(`/api/recipes/${currentRecipe.id}/apply-processed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          processedRecipe: processedJson.recipe,
        }),
      });
      const applyJson = await applyRes.json();
      if (!applyRes.ok) {
        throw new Error(applyJson.error || 'Failed to update recipe instructions');
      }

      setCurrentRecipe(applyJson.recipe as Recipe);
      setActiveTab('instructions');
    } catch (error) {
      setInstructionFetchError(
        error instanceof Error ? error.message : 'Failed to fetch instructions'
      );
    } finally {
      setIsFetchingInstructions(false);
    }
  }, [canFetchInstructions, currentRecipe.id, currentRecipe.source_url]);

  const formatTime = (minutes: number | null) => {
    if (!minutes) return null;
    if (minutes < 60) return `${minutes} minutes`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0
      ? `${hours} hour${hours > 1 ? 's' : ''} ${mins} minute${mins > 1 ? 's' : ''}`
      : `${hours} hour${hours > 1 ? 's' : ''}`;
  };

  const handleDeleteRecipe = useCallback(async () => {
    if (!canManageRecipe || isDeleting) return;
    const confirmed = window.confirm(
      'Delete this recipe permanently? This cannot be undone.'
    );
    if (!confirmed) return;

    setDeleteError(null);
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/recipes/${encodeURIComponent(currentRecipe.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete recipe');
      }
      router.push('/my-recipes');
      router.refresh();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Failed to delete recipe');
      setIsDeleting(false);
    }
  }, [canManageRecipe, currentRecipe.id, isDeleting, router]);

  return (
    <MeasurementPreferencesProvider>
    <div className="max-w-4xl mx-auto pb-8">
      <RecipeDetailUtilityHost recipeId={currentRecipe.id} ingredients={scaledIngredients} />
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink mb-2 leading-tight">
          {currentRecipe.title}
        </h1>
        {currentRecipe.description && (
          <p className="text-ink-muted mb-4 leading-relaxed">{currentRecipe.description}</p>
        )}
        {currentRecipe.image_url && (
          <div className="relative w-full h-64 md:h-96 rounded-xl overflow-hidden mb-4 bg-soft-blue/30 border border-border-subtle">
            {/* eslint-disable-next-line @next/next/no-img-element -- external recipe URLs */}
            <img
              src={currentRecipe.image_url}
              alt={currentRecipe.title}
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="flex flex-wrap gap-4 text-sm text-ink-muted mb-4 leading-relaxed">
          {currentRecipe.prep_time && (
            <span>⏱️ Prep: {formatTime(currentRecipe.prep_time)}</span>
          )}
          {currentRecipe.cook_time && (
            <span>🔥 Cook: {formatTime(currentRecipe.cook_time)}</span>
          )}
          {currentRecipe.difficulty && (
            <span className="capitalize">Difficulty: {currentRecipe.difficulty}</span>
          )}
          {currentRecipe.cuisine && <span>Cuisine: {currentRecipe.cuisine}</span>}
          {currentRecipe.category && <span>Category: {currentRecipe.category}</span>}
        </div>
        {currentRecipe.source_url && (
          <p className="text-sm mb-4">
            <a
              href={currentRecipe.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-botanical font-medium hover:underline"
            >
              Open original recipe
            </a>
          </p>
        )}
        {canFetchInstructions ? (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => void handleFetchInstructions()}
              disabled={isFetchingInstructions}
              className="inline-flex items-center gap-2 rounded-lg bg-botanical px-4 py-2 text-sm font-medium text-white hover:bg-botanical-hover disabled:opacity-60"
            >
              {isFetchingInstructions
                ? 'Parsing source with Groq...'
                : 'Parse source page with Groq'}
            </button>
            {instructionFetchError ? (
              <p className="mt-2 text-sm text-terracotta">{instructionFetchError}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mb-6 flex items-center justify-between">
        <RecipeActions recipeId={currentRecipe.id} />
        {hasHungarianIngredientLabels ? (
          <div className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-white p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setIngredientLanguage('en')}
              className={`rounded-md px-2.5 py-1 ${
                ingredientLanguage === 'en'
                  ? 'bg-botanical text-white'
                  : 'text-ink-muted hover:bg-paper'
              }`}
              aria-pressed={ingredientLanguage === 'en'}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setIngredientLanguage('hu')}
              className={`rounded-md px-2.5 py-1 ${
                ingredientLanguage === 'hu'
                  ? 'bg-botanical text-white'
                  : 'text-ink-muted hover:bg-paper'
              }`}
              aria-pressed={ingredientLanguage === 'hu'}
            >
              HU
            </button>
          </div>
        ) : null}
      </div>

      <div className="mb-6">
        <PortionAdjuster
          baseServings={currentRecipe.base_servings}
          currentServings={currentServings}
          onServingsChange={setCurrentServings}
        />
      </div>

      <div className="mb-6">
        <RecipeTabs activeTab={activeTab} onTabChange={setActiveTab} />
      </div>

      <div className="min-h-[400px]">
        {activeTab === 'ingredients' ? (
          <IngredientsList
            ingredients={scaledIngredients}
            recipeId={currentRecipe.id}
            ingredientLanguage={ingredientLanguage}
          />
        ) : (
          <div>
            <InstructionsList
              instructions={scaledInstructions}
              recipeId={currentRecipe.id}
              ingredients={scaledIngredients}
              injectIngredientQuantities={!hideInstructionQuantities}
              canFetchFromSource={canFetchInstructions}
              isFetchingFromSource={isFetchingInstructions}
              fetchFromSourceError={instructionFetchError}
              onFetchFromSource={() => void handleFetchInstructions()}
            />
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-col items-end gap-3">
        {activeTab === 'instructions' ? (
          <label className="inline-flex max-w-md cursor-pointer items-start gap-2 text-right text-sm text-ink-muted">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-subtle text-botanical focus:ring-botanical"
              checked={hideInstructionQuantities}
              onChange={(e) => {
                const checked = e.target.checked;
                setHideInstructionQuantities(checked);
                try {
                  localStorage.setItem(
                    `recipe-${currentRecipe.id}-hide-instruction-qty`,
                    checked ? '1' : '0'
                  );
                } catch {
                  /* ignore */
                }
              }}
            />
            <span>
              Hide quantities next to ingredient names in steps (shows the original
              wording only).
            </span>
          </label>
        ) : null}
        {canManageRecipe ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link
              href={`/recipes/${encodeURIComponent(currentRecipe.id)}/edit`}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-sm bg-botanical text-white rounded-md hover:bg-botanical-hover focus:outline-none focus:ring-2 focus:ring-botanical focus:ring-offset-2 transition-colors font-medium"
            >
              Edit recipe
            </Link>
            <button
              type="button"
              onClick={() => void handleDeleteRecipe()}
              disabled={isDeleting}
              className="inline-flex items-center gap-2 rounded-md border border-terracotta px-3 py-1.5 text-sm font-medium text-terracotta transition-colors hover:bg-terracotta/10 focus:outline-none focus:ring-2 focus:ring-terracotta focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isDeleting ? 'Deleting...' : 'Delete recipe'}
            </button>
          </div>
        ) : null}
        {deleteError ? <p className="text-sm text-terracotta">{deleteError}</p> : null}
      </div>
    </div>
    </MeasurementPreferencesProvider>
  );
}
