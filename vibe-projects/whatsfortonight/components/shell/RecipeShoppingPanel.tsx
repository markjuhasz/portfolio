'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Ingredient } from '@/lib/types/recipe';
import type { ShoppingLine } from '@/lib/shopping/from-plan';
import type { RecipeStorageRow } from '@/lib/storage/recipe-storage-gaps';
import { rowsMissingForShopping } from '@/lib/storage/recipe-storage-gaps';
import {
  getSelectedStore,
  subscribePreferencesChanged,
} from '@/lib/app-preferences';
import { useRecipeIngredientShopBridge } from '@/components/recipe/RecipeIngredientShopBridge';
import { mergeShoppingPicksByKey, productPickKey } from '@/lib/shopping/product-pick-key';
import { logIngredientProductPickClient } from '@/lib/shopping/log-ingredient-product-pick-client';
import { resolveMeasurementDisplay } from '@/lib/measurements';
import { useMeasurementPreferences } from '@/components/measurements/MeasurementPreferencesContext';

type RecipeShoppingPanelProps = {
  recipeId: string;
  ingredients: Ingredient[];
  /** Nested in planner: single column scroll, no pinned footer. */
  embedded?: boolean;
};

export default function RecipeShoppingPanel({
  recipeId,
  ingredients,
  embedded = false,
}: RecipeShoppingPanelProps) {
  const UNSELECTED_PICK_KEY = '__none__';
  const router = useRouter();
  const [storeLabel, setStoreLabel] = useState('');
  const [storeId, setStoreId] = useState<string | null>(null);
  const [lines, setLines] = useState<ShoppingLine[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addBusy, setAddBusy] = useState(false);
  const [addMessage, setAddMessage] = useState<{ kind: 'err' | 'info'; text: string } | null>(null);
  /** Which shopping lines have the alternative products list expanded */
  const [alternativesOpen, setAlternativesOpen] = useState<Record<number, boolean>>({});
  /** Per-line user choice from the radio picker (`productPickKey`: EAN or `__cat__:uuid`). */
  const [selectedPickKeyByLine, setSelectedPickKeyByLine] = useState<Record<number, string>>({});

  const {
    setPreviewLines,
    productEanByIngredientId,
    setProductPickForIngredient,
    clearProductPickForIngredient,
    semanticAlternativesByIngredientId,
    clearAllSemanticAlternatives,
    offShopPickByIngredientId,
    setOffShopPickForIngredient,
    clearAllOffShopPicks,
    requestOpenPickerForIngredient,
  } = useRecipeIngredientShopBridge();
  const { mergedOverrides, ingredientUnitOverrides } = useMeasurementPreferences();

  function IconArrowsRightLeft(props: { className?: string }) {
    return (
      <svg
        className={props.className}
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M8 3 4 7l4 4" />
        <path d="M4 7h16" />
        <path d="m16 21 4-4-4-4" />
        <path d="M20 17H4" />
      </svg>
    );
  }

  function IconX(props: { className?: string }) {
    return (
      <svg
        className={props.className}
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden
      >
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </svg>
    );
  }

  const ingPayload = useMemo(
    () =>
      ingredients.map((i) => ({
        id: i.id,
        name: i.name,
        quantity: i.quantity,
        unit: i.unit ?? '',
        notes: i.notes ?? null,
        group: i.group ?? null,
      })),
    [ingredients]
  );

  const ingKey = useMemo(() => JSON.stringify(ingPayload), [ingPayload]);

  const refreshStore = useCallback(() => {
    const s = getSelectedStore();
    setStoreLabel(`${s.city} · ${s.label}`);
    setStoreId(s.storeId);
  }, []);

  useEffect(() => {
    refreshStore();
    return subscribePreferencesChanged(refreshStore);
  }, [refreshStore]);

  const loadPreview = useCallback(async () => {
    if (!storeId) {
      setLines(null);
      setPreviewLines(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setAddMessage(null);
    try {
      const res = await fetch('/api/recipes/shopping-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          store_id: storeId,
          recipe_id: recipeId,
          ingredients: ingPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Preview failed (${res.status})`);
      }
      const loaded = data.lines ?? [];
      setLines(loaded);
      setPreviewLines(loaded);
      clearAllSemanticAlternatives();
      clearAllOffShopPicks();
    } catch (e) {
      setLines(null);
      setPreviewLines(null);
      setError(e instanceof Error ? e.message : 'Could not load preview');
    } finally {
      setLoading(false);
    }
  }, [
    storeId,
    recipeId,
    ingPayload,
    ingKey,
    setPreviewLines,
    clearAllSemanticAlternatives,
    clearAllOffShopPicks,
  ]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  useEffect(() => {
    setAlternativesOpen({});
    if (!lines?.length) {
      setSelectedPickKeyByLine({});
      return;
    }
    setSelectedPickKeyByLine((prev) => {
      const next: Record<number, string> = { ...prev };
      lines.forEach((line, idx) => {
        const ingId = line.ingredient_id;
        // External picker selection (ingredient badge) is authoritative for this ingredient.
        if (ingId && productEanByIngredientId[ingId] !== undefined) {
          next[idx] = productEanByIngredientId[ingId];
          return;
        }
        // Keep explicit user choice (including "__none__" from remove action).
        if (next[idx] !== undefined) return;
        if (line.best_product) {
          next[idx] = productPickKey(line.best_product);
        }
      });
      return next;
    });
  }, [lines, productEanByIngredientId]);

  const displayTotals = useMemo(() => {
    if (!lines?.length) {
      return { total: 0, priced: 0, approx: 0 };
    }
    let total = 0;
    let priced = 0;
    let approx = 0;
    lines.forEach((line, idx) => {
      const ingId = line.ingredient_id;
      const semantic = ingId ? semanticAlternativesByIngredientId[ingId] ?? [] : [];
      const off =
        ingId && offShopPickByIngredientId[ingId]
          ? offShopPickByIngredientId[ingId]!
          : null;
      const merged = mergeShoppingPicksByKey(
        line.best_product ? [line.best_product] : [],
        line.alternative_products ?? [],
        semantic,
        off ? [off] : []
      );
      const selectedKey =
        selectedPickKeyByLine[idx] ??
        (line.best_product ? productPickKey(line.best_product) : '') ??
        '';
      const chosen =
        selectedKey === UNSELECTED_PICK_KEY
          ? null
          : merged.find((c) => productPickKey(c) === selectedKey) ?? line.best_product ?? null;
      const p = chosen?.price_huf;
      if (typeof p === 'number' && Number.isFinite(p)) {
        const packs = line.packs_needed ?? 1;
        total += p * packs;
        priced += 1;
        if (line.pack_reconciled === false) approx += 1;
      }
    });
    return { total, priced, approx };
  }, [
    lines,
    selectedPickKeyByLine,
    semanticAlternativesByIngredientId,
    offShopPickByIngredientId,
    UNSELECTED_PICK_KEY,
  ]);

  const addMissingToShoppingList = useCallback(async () => {
    setAddBusy(true);
    setAddMessage(null);
    try {
      type BatchItem = {
        item_name: string;
        quantity: number;
        unit: string;
        store_product_store_id?: string | null;
        store_product_ean?: string | null;
        retailer_catalog_product_id?: string | null;
        price_huf_snapshot?: number | null;
        nutriscore_grade_snapshot?: string | null;
        packs_needed?: number | null;
      };

      let items: BatchItem[] = [];

      if (lines && lines.length > 0) {
        items = lines.map((l, idx) => {
          const resolved = resolveMeasurementDisplay(
            l.quantity,
            l.unit?.trim() || '',
            mergedOverrides,
            l.ingredient_name,
            ingredientUnitOverrides
          );
          const ingId = l.ingredient_id;
          const semantic = ingId ? semanticAlternativesByIngredientId[ingId] ?? [] : [];
          const off =
            ingId && offShopPickByIngredientId[ingId]
              ? offShopPickByIngredientId[ingId]!
              : null;
          const merged = mergeShoppingPicksByKey(
            l.best_product ? [l.best_product] : [],
            l.alternative_products ?? [],
            semantic,
            off ? [off] : []
          );
          const selectedKey =
            selectedPickKeyByLine[idx] ??
            (l.best_product ? productPickKey(l.best_product) : '') ??
            '';
          const chosen =
            selectedKey === UNSELECTED_PICK_KEY
              ? null
              : merged.find((c) => productPickKey(c) === selectedKey) ?? l.best_product ?? null;
          const offShop = !!chosen?.off_shop;
          const storagePick = !!chosen?.storage_line_key;
          const hasSku =
            !!(chosen?.ean && chosen.ean.trim()) && !offShop && !storagePick;
          const catalogId =
            !offShop && !storagePick
              ? chosen?.retailer_catalog_product_id?.trim() || l.retailer_catalog_product_id
              : null;
          const itemName =
            offShop || storagePick ? (chosen?.name?.trim() ? chosen.name : l.ingredient_name) : l.ingredient_name;
          return {
            item_name: itemName,
            quantity: resolved.quantity,
            unit: resolved.unitLabel?.trim() || '',
            store_product_store_id: hasSku ? storeId : null,
            store_product_ean: hasSku ? chosen!.ean : null,
            retailer_catalog_product_id: catalogId?.trim() ? catalogId : null,
            price_huf_snapshot: chosen?.price_huf ?? null,
            nutriscore_grade_snapshot: chosen?.nutriscore_grade ?? null,
            packs_needed: l.packs_needed ?? null,
          };
        });
      } else {
        const res = await fetch('/api/recipes/storage-match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ ingredients: ingPayload }),
        });
        const data = (await res.json()) as {
          ingredients?: RecipeStorageRow[];
          authenticated?: boolean;
        };
        if (!res.ok) {
          throw new Error((data as { error?: string }).error || 'Storage match failed');
        }
        const missing = rowsMissingForShopping(data.ingredients ?? []);
        items = missing.map((r) => ({
          item_name: r.name,
          quantity: r.shopping_quantity,
          unit: (r.shopping_unit || '').trim(),
        }));
      }

      if (items.length === 0) {
        setAddMessage({ kind: 'info', text: 'Nothing missing to add for this portion.' });
        return;
      }

      const res = await fetch('/api/shopping-list/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ items }),
      });
      if (res.status === 401) {
        throw new Error('Sign in to save items to your shopping list.');
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(
          typeof (err as { error?: string }).error === 'string'
            ? (err as { error: string }).error
            : 'Could not add items'
        );
      }

      router.push('/shopping/list');
    } catch (e) {
      setAddMessage({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Something went wrong',
      });
    } finally {
      setAddBusy(false);
    }
  }, [
    lines,
    ingPayload,
    selectedPickKeyByLine,
    storeId,
    semanticAlternativesByIngredientId,
    offShopPickByIngredientId,
    mergedOverrides,
    ingredientUnitOverrides,
    router,
    UNSELECTED_PICK_KEY,
  ]);

  const headerBlock = (
    <div>
      <h3 className="font-display text-sm font-semibold text-ink">Shopping preview</h3>
      <p className="mt-2 text-xs font-medium text-ink">
        Store: <span className="text-ink-muted font-normal">{storeLabel}</span>
      </p>
      {!storeId ? (
        <p className="mt-2 text-xs text-terracotta">
          Pick a specific store in settings to see prices and shelf matches.
        </p>
      ) : null}
    </div>
  );

  const listBlock = loading ? (
    <p className="text-xs text-ink-muted" role="status">
      Loading matches…
    </p>
  ) : error ? (
    <div className="rounded-lg border border-border-subtle bg-white px-3 py-2 text-xs">
      <p className="text-terracotta font-medium" role="alert">
        {error}
      </p>
      <button
        type="button"
        onClick={() => void loadPreview()}
        className="mt-2 text-botanical font-medium hover:underline"
      >
        Retry
      </button>
    </div>
  ) : !storeId ? (
    <p className="text-xs text-ink-muted">
      Once a store is selected, you&apos;ll see suggested products and a rough basket total.
    </p>
  ) : !lines || lines.length === 0 ? (
    <p className="text-xs text-ink-muted">
      Nothing to buy for this portion — you likely have these covered.
    </p>
  ) : (
    <ul className="space-y-3">
          {lines.map((line, lineIndex) => {
            const resolvedQty = resolveMeasurementDisplay(
              line.quantity,
              line.unit?.trim() || '',
              mergedOverrides,
              line.ingredient_name,
              ingredientUnitOverrides
            );
            const alts = line.alternative_products ?? [];
            const altsOpen = !!alternativesOpen[lineIndex];
            const semantic =
              line.ingredient_id && semanticAlternativesByIngredientId[line.ingredient_id]
                ? semanticAlternativesByIngredientId[line.ingredient_id]!
                : [];
            const offPick =
              line.ingredient_id && offShopPickByIngredientId[line.ingredient_id]
                ? offShopPickByIngredientId[line.ingredient_id]!
                : null;
            const allCandidates = mergeShoppingPicksByKey(
              line.best_product ? [line.best_product] : [],
              alts,
              semantic,
              offPick ? [offPick] : []
            );
            /** Show picker whenever there is more than one shelf/catalog option to compare. */
            const showProductPicker = allCandidates.length > 1;
            const selectedPickKey =
              selectedPickKeyByLine[lineIndex] ??
              (line.best_product ? productPickKey(line.best_product) : '') ??
              '';
            const selected =
              selectedPickKey === UNSELECTED_PICK_KEY
                ? null
                : allCandidates.find((c) => productPickKey(c) === selectedPickKey) ??
                  line.best_product ??
                  null;
            const showPackHint =
              (line.packs_needed ?? 1) > 1 && line.pack_reconciled !== false;
            const hasPickerChoices = allCandidates.length > 0;
            return (
              <li
                key={`shop-line-${lineIndex}-${line.ingredient_name}`}
                className="rounded-lg border border-border-subtle bg-white px-3 py-2.5 text-sm"
              >
                <div className="font-semibold text-ink leading-snug">{line.ingredient_name}</div>
                {line.quantity > 0 ? (
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    To buy for this portion:{' '}
                    <span className="font-medium text-ink tabular-nums">
                      {resolvedQty.quantity}
                      {resolvedQty.unitLabel ? ` ${resolvedQty.unitLabel}` : ''}
                    </span>
                    {showPackHint ? (
                      <span className="ml-1 text-ink-muted">
                        (≈ {line.packs_needed} packs)
                      </span>
                    ) : null}
                  </p>
                ) : null}
                {line.coverage === 'insufficient' ? (
                  <p className="mt-1 text-[11px] text-amber-900 font-medium leading-snug">
                    You have some in storage, but not enough for these servings.
                  </p>
                ) : null}
                {line.best_product ? (
                  <div className="mt-1.5">
                    <div className="text-xs text-ink-muted space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-ink">
                            {selected?.name ?? 'No product selected'}
                          </span>
                          {selected?.nutriscore_grade ? (
                            <span
                              className="inline-flex h-4 items-center justify-center rounded bg-black/5 px-1 text-[10px] font-semibold uppercase text-ink"
                              title={`Nutri-Score ${selected.nutriscore_grade}`}
                            >
                              {selected.nutriscore_grade}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            title="Change selected product"
                            onClick={() => {
                              if (line.ingredient_id) {
                                requestOpenPickerForIngredient(line.ingredient_id);
                                return;
                              }
                              setAlternativesOpen((prev) => ({
                                ...prev,
                                [lineIndex]: !prev[lineIndex],
                              }));
                            }}
                            disabled={!hasPickerChoices}
                            className="rounded-md p-1 text-ink-muted hover:bg-black/[0.06] hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <IconArrowsRightLeft className="block" />
                          </button>
                          <button
                            type="button"
                            title="Remove selected product"
                            onClick={() => {
                              setSelectedPickKeyByLine((prev) => ({
                                ...prev,
                                [lineIndex]: UNSELECTED_PICK_KEY,
                              }));
                              if (line.ingredient_id) {
                                clearProductPickForIngredient(line.ingredient_id);
                                setOffShopPickForIngredient(line.ingredient_id, null);
                              }
                            }}
                            className="rounded-md p-1 text-ink-muted hover:bg-red-600/10 hover:text-red-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical"
                          >
                            <IconX className="block" />
                          </button>
                        </div>
                      </div>
                      {selected?.price_huf != null ? (
                        <div className="font-medium text-ink">
                          ~{Math.round(selected.price_huf)} Ft
                          {showPackHint ? ` × ${line.packs_needed}` : ''}
                        </div>
                      ) : (
                        <div>{selected ? 'No price on file' : 'No product selected'}</div>
                      )}
                    </div>
                    {altsOpen && hasPickerChoices ? (
                      <div className="mt-2 border-t border-border-subtle pt-2">
                        <fieldset className="space-y-1.5 text-xs text-ink-muted">
                          <legend className="sr-only">
                            Choose a product for {line.ingredient_name}
                          </legend>
                          {allCandidates.map((cand, candIdx) => {
                            const candKey = productPickKey(cand);
                            const id = `line-${lineIndex}-pick-${candKey}-${candIdx}`;
                            const checked = candKey === (selectedPickKey ?? '').trim();
                            return (
                              <label
                                key={id}
                                htmlFor={id}
                                className={`flex items-start gap-2 rounded px-1 py-1 leading-snug cursor-pointer ${
                                  checked ? 'bg-soft-blue/40' : 'hover:bg-black/[0.03]'
                                }`}
                              >
                                <input
                                  id={id}
                                  type="radio"
                                  name={`line-${lineIndex}-pick`}
                                  value={candKey}
                                  checked={checked}
                                  onChange={() => {
                                    setSelectedPickKeyByLine((prev) => ({
                                      ...prev,
                                      [lineIndex]: candKey,
                                    }));
                                    if (line.ingredient_id) {
                                      setProductPickForIngredient(line.ingredient_id, candKey);
                                    }
                                    if (
                                      storeId &&
                                      !cand.off_shop &&
                                      !cand.storage_line_key &&
                                      (!!cand.ean?.trim() || !!cand.retailer_catalog_product_id?.trim())
                                    ) {
                                      logIngredientProductPickClient({
                                        storeId,
                                        recipeId: recipeId,
                                        ingredientId: line.ingredient_id ?? null,
                                        ingredientNameSnapshot: line.ingredient_name,
                                        productNameSnapshot: cand.name,
                                        storeProductEan: cand.ean?.trim() || null,
                                        retailerCatalogProductId:
                                          cand.retailer_catalog_product_id?.trim() || null,
                                        source: 'recipe_shopping_panel',
                                      });
                                    }
                                  }}
                                  className="mt-0.5"
                                />
                                <span className="flex-1">
                                  <span className="flex items-center gap-1.5 text-ink">
                                    {cand.name}
                                    {cand.nutriscore_grade ? (
                                      <span className="inline-flex h-4 items-center justify-center rounded bg-black/5 px-1 text-[10px] font-semibold uppercase">
                                        {cand.nutriscore_grade}
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="block text-ink-muted mt-0.5">
                                    {cand.price_huf != null
                                      ? `~${Math.round(cand.price_huf)} Ft`
                                      : 'No price on file'}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        </fieldset>
                      </div>
                    ) : null}
                  </div>
                ) : line.retailer_catalog_name_hu ? (
                  <p className="mt-1 text-xs text-ink-muted leading-snug">
                    Catalog match: <span className="text-ink">{line.retailer_catalog_name_hu}</span>
                    — no barcoded shelf row for this store yet (check OFF/barcode data or try another
                    shop).
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted leading-snug">
                    No storefront or barcoded match for this store yet.
                  </p>
                )}
              </li>
            );
          })}
    </ul>
  );

  const addMessageBlock =
    addMessage != null ? (
      <p
        className={`text-xs leading-relaxed ${
          addMessage.kind === 'err' ? 'text-terracotta font-medium' : 'text-ink-muted'
        }`}
        role={addMessage.kind === 'err' ? 'alert' : 'status'}
      >
        {addMessage.text}
      </p>
    ) : null;

  const priceAndActions = (
    <>
      {storeId && lines && lines.length > 0 ? (
        <div className="rounded-xl border border-border-subtle bg-soft-blue/30 px-3 py-3 text-sm">
          <div className="font-semibold text-ink">
            About {Math.round(displayTotals.total).toLocaleString('hu-HU')} Ft total (est.)
          </div>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => void addMissingToShoppingList()}
        disabled={addBusy || !ingPayload.length}
        className="inline-flex w-full items-center justify-center rounded-lg bg-botanical py-2.5 text-sm font-semibold text-white hover:bg-botanical-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {addBusy ? 'Adding…' : 'Add missing to shopping list'}
      </button>
    </>
  );

  if (embedded) {
    return (
      <div className="space-y-4">
        {headerBlock}
        {listBlock}
        {addMessageBlock}
        {priceAndActions}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-0">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-0.5">
        {headerBlock}
        {listBlock}
        {addMessageBlock}
      </div>
      <div className="shrink-0 space-y-2 border-t border-border-subtle bg-paper pt-3">
        {priceAndActions}
      </div>
    </div>
  );
}
