'use client';

import { useState, useEffect, useMemo } from 'react';
import { Ingredient } from '@/lib/types/recipe';
import type { RecipeStorageRow } from '@/lib/storage/recipe-storage-gaps';
import MeasurementBadge, {
  type StorageCoverageTone,
} from '@/components/measurements/MeasurementBadge';
import IngredientCoverageTrigger from '@/components/recipe/IngredientCoverageTrigger';
import { useOptionalRecipeIngredientShopBridge } from '@/components/recipe/RecipeIngredientShopBridge';

function storageInfoFromPickKey(pickKey: string): string | null {
  const raw = pickKey.trim();
  if (!raw.startsWith('__stor__:')) return null;
  const payload = raw.slice('__stor__:'.length);
  const parts = payload.split(':');
  if (parts.length < 3) return 'Selected storage item';
  const source = parts[1] === 'pantry' ? 'Pantry' : parts[1] === 'shelf' ? 'Shelf' : 'Storage';
  const label = parts.slice(2).join(':').trim();
  if (!label) return `${source} item`;
  return `${label} · ${source}`;
}

function ingredientStorageTone(
  m: RecipeStorageRow | undefined,
  loading: boolean,
  hasSelectedStoragePick: boolean
): StorageCoverageTone {
  if (loading) return 'neutral';
  // If user explicitly picked a storage row in the ingredient dropdown, reflect that immediately.
  if (hasSelectedStoragePick) {
    // Manual storage pick is authoritative, even when unit comparison is unreliable.
    return 'sufficient';
  }
  if (!m) return 'neutral';
  if (m.always_available) return 'sufficient';
  if (m.matched && m.shopping_quantity === 0) return 'sufficient';
  if (m.matched && m.shopping_quantity > 0) return 'short';
  if (!m.matched && m.shopping_quantity > 0) return 'none';
  return 'neutral';
}

interface IngredientsListProps {
  ingredients: Ingredient[];
  /** When viewing a saved recipe, enables analytics on ingredient → product picks. */
  recipeId?: string | null;
  ingredientLanguage?: 'en' | 'hu';
}

export default function IngredientsList({
  ingredients,
  recipeId = null,
  ingredientLanguage = 'hu',
}: IngredientsListProps) {
  const shopBridge = useOptionalRecipeIngredientShopBridge();
  const [selectedIngredients, setSelectedIngredients] = useState<Set<string>>(
    new Set()
  );
  const [addingToFridge, setAddingToFridge] = useState<string | null>(null);

  const [matchRows, setMatchRows] = useState<RecipeStorageRow[] | null>(null);
  const [storageAuthenticated, setStorageAuthenticated] = useState(false);
  const [matchLoading, setMatchLoading] = useState(true);
  const [showStorageMatch, setShowStorageMatch] = useState(false);
  const [storageMatchRefreshKey, setStorageMatchRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setMatchLoading(true);
      try {
        const res = await fetch('/api/recipes/storage-match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            ingredients: ingredients.map((i) => ({
              id: i.id,
              name: i.name,
              quantity: i.quantity,
              unit: i.unit ?? '',
            })),
          }),
        });
        const data = await res.json();
        if (cancelled || !res.ok) return;
        setMatchRows(data.ingredients ?? null);
        setStorageAuthenticated(!!data.authenticated);
      } catch {
        if (!cancelled) setMatchRows(null);
      } finally {
        if (!cancelled) setMatchLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ingredients, storageMatchRefreshKey]);

  const matchById = useMemo(() => {
    const m = new Map<string, RecipeStorageRow>();
    matchRows?.forEach((r) => m.set(r.id, r));
    return m;
  }, [matchRows]);

  const toggleIngredient = (ingredientId: string) => {
    const newSelected = new Set(selectedIngredients);
    if (newSelected.has(ingredientId)) {
      newSelected.delete(ingredientId);
    } else {
      newSelected.add(ingredientId);
    }
    setSelectedIngredients(newSelected);
  };

  const handleAddToFridge = async (ingredient: Ingredient) => {
    setAddingToFridge(ingredient.id);
    try {
      const response = await fetch('/api/pantry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          custom_label: ingredient.name,
          quantity: ingredient.quantity,
          unit: ingredient.unit || '',
          location: 'fridge',
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to add to pantry');
      }

      const newSelected = new Set(selectedIngredients);
      newSelected.delete(ingredient.id);
      setSelectedIngredients(newSelected);
    } catch (error) {
      console.error('Error adding to pantry:', error);
      alert('Failed to add item to pantry. Please try again.');
    } finally {
      setAddingToFridge(null);
    }
  };

  const groupedIngredients = ingredients.reduce(
    (acc, ingredient) => {
      const group = ingredient.group || 'main';
      if (!acc[group]) {
        acc[group] = [];
      }
      acc[group].push(ingredient);
      return acc;
    },
    {} as Record<string, Ingredient[]>
  );

  const hasGroups = Object.keys(groupedIngredients).length > 1;
  const getIngredientLabel = (ingredient: Ingredient): string => {
    const primaryLabel =
      ingredient.name_hu?.trim() &&
      ingredient.name_hu.trim() !== ingredient.name.trim()
        ? ingredient.name_hu.trim()
        : ingredient.name.trim();
    const aliasLabel =
      ingredient.name_alias?.trim() ||
      (ingredient.name_hu?.trim() &&
      ingredient.name_hu.trim() !== ingredient.name.trim()
        ? ingredient.name.trim()
        : null);
    if (ingredientLanguage === 'en' && aliasLabel) return aliasLabel;
    return primaryLabel;
  };

  const describeStorageRow = (row: RecipeStorageRow): string | null => {
    if (row.always_available) {
      return 'Treated as already in your kitchen (salt, oil, water, etc.).';
    }
    if (!row.matched) {
      return 'No matching pantry or shelf item found.';
    }
    if (row.storage_lines.length === 0) {
      return null;
    }
    const parts = row.storage_lines.map((line) => {
      const u = line.unit ? `${line.unit} ` : '';
      const src = line.source === 'pantry' ? 'pantry' : 'shelf';
      return `${line.quantity} ${u}${line.label} (${src})`;
    });
    let s = `In storage: ${parts.join('; ')}`;
    if (row.have_in_recipe_unit != null && !row.quantity_compare_unreliable) {
      const u = row.unit ? ` ${row.unit}` : '';
      s += ` · ≈ ${row.have_in_recipe_unit}${u} total for this ingredient`;
    }
    if (
      row.shopping_quantity === 0 &&
      !row.quantity_compare_unreliable &&
      row.matched
    ) {
      s += ' · Enough for this recipe.';
    }
    if (row.note) {
      s += ` · ${row.note}`;
    }
    return s;
  };

  return (
    <div className="space-y-4">
      {Object.entries(groupedIngredients).map(([group, groupIngredients]) => (
        <div key={group}>
          {hasGroups && group !== 'main' && (
            <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-2">
              {group}
            </h3>
          )}
          <ul className="space-y-2">
            {groupIngredients.map((ingredient) => {
              const isSelected = selectedIngredients.has(ingredient.id);
              const ingredientLabel = getIngredientLabel(ingredient);
              const m = matchById.get(ingredient.id);
              const storageDesc =
                showStorageMatch && m ? describeStorageRow(m) : null;
              const hasSelectedStoragePick = (
                shopBridge?.productEanByIngredientId[ingredient.id] ?? ''
              )
                .trim()
                .startsWith('__stor__:');
              const selectedPickKey =
                (shopBridge?.productEanByIngredientId[ingredient.id] ?? '').trim();
              const selectedStoragePick =
                shopBridge?.offShopPickByIngredientId[ingredient.id];
              const selectedStorageInfo =
                selectedStoragePick?.storage_line_key
                  ? selectedStoragePick.name
                  : storageInfoFromPickKey(selectedPickKey);
              const hasVisibleSelectedStorage = Boolean(selectedStorageInfo?.trim());
              const tone = ingredientStorageTone(
                m,
                matchLoading,
                hasSelectedStoragePick && hasVisibleSelectedStorage
              );
              return (
                <li
                  key={ingredient.id}
                  className={`flex flex-col gap-2 p-3 rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-soft-blue/80 border-2 border-botanical/40'
                      : 'hover:bg-paper border-2 border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleIngredient(ingredient.id)}
                      className="w-5 h-5 shrink-0 text-botanical rounded focus:ring-botanical cursor-pointer"
                      aria-label={`Select ${ingredientLabel}`}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <MeasurementBadge
                          quantity={ingredient.quantity}
                          sourceUnit={ingredient.unit ?? ''}
                          ingredientName={ingredientLabel}
                        />
                        <IngredientCoverageTrigger
                          ingredient={ingredient}
                          recipeId={recipeId}
                          tone={tone}
                          matchRow={m}
                          storageAuthenticated={storageAuthenticated}
                          matchLoading={matchLoading}
                          onStorageMatchRejected={() =>
                            setStorageMatchRefreshKey((k) => k + 1)
                          }
                        />
                      </div>
                      {ingredient.notes && (
                        <span className="text-sm text-gray-500 block mt-1">
                          {ingredient.notes}
                        </span>
                      )}
                      {showStorageMatch && storageDesc && (
                        <p className="text-sm text-ink-muted mt-2 leading-snug border-l-2 border-botanical/30 pl-2">
                          {storageDesc}
                        </p>
                      )}
                      {selectedStorageInfo ? (
                        <p className="text-sm text-ink-muted mt-2 leading-snug border-l-2 border-emerald-600/40 pl-2">
                          Using selected storage item: {selectedStorageInfo}
                        </p>
                      ) : null}
                      {showStorageMatch &&
                        m &&
                        storageAuthenticated &&
                        !m.always_available &&
                        m.matched &&
                        !m.quantity_compare_unreliable &&
                        m.shopping_quantity > 0 && (
                          <p className="text-sm text-amber-800 mt-1 font-medium">
                            Still to buy: {m.shopping_quantity}
                            {m.shopping_unit ? ` ${m.shopping_unit}` : ''}
                          </p>
                        )}
                      {showStorageMatch &&
                        m &&
                        storageAuthenticated &&
                        !m.always_available &&
                        m.matched &&
                        m.quantity_compare_unreliable &&
                        m.shopping_quantity > 0 && (
                          <p className="text-sm text-amber-800 mt-1 font-medium">
                            Shopping list: {m.shopping_quantity}
                            {m.shopping_unit ? ` ${m.shopping_unit}` : ''} (units
                            may not match your storage — check before buying)
                          </p>
                        )}
                    </div>
                  </div>
                  {isSelected && (
                    <div className="flex gap-2 ml-8 flex-wrap">
                      <button
                        onClick={() => handleAddToFridge(ingredient)}
                        disabled={addingToFridge === ingredient.id}
                        className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {addingToFridge === ingredient.id
                          ? 'Adding...'
                          : 'Add to Pantry'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="pt-4 mt-2 border-t border-border-subtle flex flex-col items-end gap-2 text-right">
        {matchLoading ? (
          <span className="text-xs text-ink-muted">Checking your storage…</span>
        ) : !storageAuthenticated ? (
          <span className="text-xs text-ink-muted max-w-md">
            Sign in to compare this recipe to your pantry and shelf.
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => setShowStorageMatch((v) => !v)}
          disabled={matchLoading}
          className="text-xs px-2 py-1 rounded-md border border-border-subtle bg-paper text-ink-muted hover:text-ink hover:bg-soft-blue/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {showStorageMatch ? 'Hide storage details' : 'Show storage details'}
        </button>
      </div>
    </div>
  );
}
