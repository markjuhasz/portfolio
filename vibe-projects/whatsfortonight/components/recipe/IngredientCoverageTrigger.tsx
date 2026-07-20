'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Ingredient } from '@/lib/types/recipe';
import type { RecipeStorageRow } from '@/lib/storage/recipe-storage-gaps';
import type { StorageCoverageTone } from '@/components/measurements/MeasurementBadge';
import type { ShoppingLine, ShoppingProductPick } from '@/lib/shopping/from-plan';
import { useRecipeIngredientShopBridge } from '@/components/recipe/RecipeIngredientShopBridge';
import { getSelectedStore, subscribePreferencesChanged } from '@/lib/app-preferences';
import { mergeShoppingPicksByKey, productPickKey } from '@/lib/shopping/product-pick-key';
import { logIngredientProductPickClient } from '@/lib/shopping/log-ingredient-product-pick-client';
import {
  catalogStorefrontRowToShoppingPick,
  type CatalogStorefrontProductJson,
} from '@/lib/shopping/catalog-storefront-to-pick';
import {
  buildOffShopProductPick,
  storageInventoryItemToPick,
} from '@/lib/shopping/storage-inventory-pick';

const DISPLAY_LIMIT = 6;
/** Full-catalog search when the user types in the popover (storefront pool size). */
const CATALOG_SEARCH_LIMIT = 48;

type CatalogBarcodedProductJson = {
  ean: string;
  name: string;
  nutriscore_grade?: string | null;
  price_huf?: number | null;
  seasonal_score?: number | null;
  availability_confidence?: number | null;
  pack_size?: number | null;
  pack_unit?: string | null;
};

function useNarrowScreen(breakpointPx: number): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(`(max-width: ${breakpointPx}px)`);
    const fn = () => setNarrow(mq.matches);
    fn();
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [breakpointPx]);
  return narrow;
}

const BADGE_BASE =
  'inline-flex max-w-full min-w-0 shrink-0 items-center gap-0.5 rounded-full border px-2 py-0.5 text-sm font-semibold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 transition-colors';

const BADGE_BY_TONE: Record<Exclude<StorageCoverageTone, 'neutral'>, string> = {
  sufficient: `${BADGE_BASE} border-emerald-600/45 bg-emerald-600/12 text-emerald-950 focus-visible:ring-emerald-600/40`,
  short: `${BADGE_BASE} border-amber-600/45 bg-amber-500/14 text-amber-950 focus-visible:ring-amber-600/40`,
  none: `${BADGE_BASE} border-red-600/45 bg-red-600/12 text-red-950 focus-visible:ring-red-600/40`,
};

function shopCandidatesFromLine(line: ShoppingLine | undefined): ShoppingProductPick[] {
  if (!line?.best_product) return [];
  const alts = line.alternative_products ?? [];
  return [line.best_product, ...alts];
}

function catalogBarcodedRowToShoppingPick(
  row: CatalogBarcodedProductJson
): ShoppingProductPick {
  return {
    ean: row.ean,
    name: row.name,
    nutriscore_grade: row.nutriscore_grade ?? null,
    price_huf: row.price_huf ?? null,
    seasonal_score: row.seasonal_score ?? null,
    availability_confidence: row.availability_confidence ?? null,
    pack_size: row.pack_size ?? null,
    pack_unit: row.pack_unit ?? null,
    retailer_catalog_product_id: null,
  };
}

function storagePickFromKey(pickKey: string): ShoppingProductPick | null {
  const raw = pickKey.trim();
  if (!raw.startsWith('__stor__:')) return null;
  const payload = raw.slice('__stor__:'.length);
  const parts = payload.split(':');
  if (parts.length < 3) return null;
  const source = parts[1] === 'pantry' ? 'Pantry' : parts[1] === 'shelf' ? 'Shelf' : 'Storage';
  const label = parts.slice(2).join(':').trim();
  return {
    ean: '',
    name: label ? `${label} · ${source}` : 'Selected storage item',
    nutriscore_grade: null,
    price_huf: null,
    seasonal_score: null,
    availability_confidence: null,
    pack_size: null,
    pack_unit: null,
    retailer_catalog_product_id: null,
    storage_line_key: raw,
  };
}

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

type SearchScope = 'shop' | 'storage';

type Props = {
  ingredient: Ingredient;
  recipeId?: string | null;
  tone: StorageCoverageTone;
  matchRow: RecipeStorageRow | undefined;
  storageAuthenticated: boolean;
  matchLoading: boolean;
  /** After the user rejects a storage match, refetch storage rows. */
  onStorageMatchRejected?: () => void;
};

export default function IngredientCoverageTrigger({
  ingredient,
  recipeId = null,
  tone,
  matchRow,
  storageAuthenticated,
  matchLoading,
  onStorageMatchRejected,
}: Props) {
  const bridge = useRecipeIngredientShopBridge();
  const {
    setSemanticAlternativesForIngredient,
    setProductPickForIngredient,
    setOffShopPickForIngredient,
    clearProductPickForIngredient,
    requestedPickerIngredientId,
    requestOpenPickerForIngredient,
  } = bridge;
  const narrow = useNarrowScreen(768);
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const [storeId, setStoreId] = useState<string | null>(null);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [debouncedCatalogQuery, setDebouncedCatalogQuery] = useState('');
  /** Fetches ingredient-name semantic picks for the default list (search box empty). */
  const [defaultSemanticLoading, setDefaultSemanticLoading] = useState(false);
  /** Full-storefront search results when the user types (not merged into default picks). */
  const [searchCatalogPicks, setSearchCatalogPicks] = useState<ShoppingProductPick[] | null>(null);
  const [catalogSearchLoading, setCatalogSearchLoading] = useState(false);
  const [searchScope, setSearchScope] = useState<SearchScope>('shop');
  const [storagePicks, setStoragePicks] = useState<ShoppingProductPick[]>([]);
  const [storageLoading, setStorageLoading] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const sync = () => setStoreId(getSelectedStore().storeId);
    sync();
    return subscribePreferencesChanged(sync);
  }, []);

  const previewLine = bridge.previewLines?.find((l) => l.ingredient_id === ingredient.id);
  const overrideKey = bridge.productEanByIngredientId[ingredient.id];
  const persistedStoragePick = bridge.offShopPickByIngredientId[ingredient.id];
  const restoredStoragePick =
    persistedStoragePick?.storage_line_key
      ? persistedStoragePick
      : overrideKey?.trim().startsWith('__stor__:')
      ? storagePickFromKey(overrideKey)
      : null;

  useEffect(() => {
    if (!open || narrow) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popoverRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open, narrow]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      setCatalogQuery('');
      setDebouncedCatalogQuery('');
      setSearchCatalogPicks(null);
      setSearchScope('shop');
    }
    wasOpenRef.current = true;
  }, [open, ingredient.name, ingredient.id]);

  useEffect(() => {
    if (!open) {
      setSearchCatalogPicks(null);
    }
  }, [open]);

  useEffect(() => {
    if (requestedPickerIngredientId !== ingredient.id) return;
    setOpen(true);
    requestOpenPickerForIngredient(null);
  }, [ingredient.id, requestOpenPickerForIngredient, requestedPickerIngredientId]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedCatalogQuery(catalogQuery.trim()), 380);
    return () => window.clearTimeout(t);
  }, [catalogQuery]);

  /** Default list: same semantic picks as before, but always driven by the recipe line name — not the search box. */
  useEffect(() => {
    if (!open || !storeId || searchScope !== 'shop') {
      setDefaultSemanticLoading(false);
      return;
    }
    if (debouncedCatalogQuery.length >= 2) {
      setDefaultSemanticLoading(false);
      return;
    }
    const q = ingredient.name.trim();
    if (q.length < 2) {
      setSemanticAlternativesForIngredient(ingredient.id, []);
      setDefaultSemanticLoading(false);
      return;
    }
    let cancelled = false;
    setDefaultSemanticLoading(true);
    void (async () => {
      try {
        const res = await fetch('/api/recipes/ingredient-semantic-picks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            store_id: storeId,
            query: q,
            limit: DISPLAY_LIMIT,
          }),
        });
        const data = (await res.json()) as { picks?: ShoppingProductPick[]; error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setSemanticAlternativesForIngredient(ingredient.id, []);
          return;
        }
        const picks = Array.isArray(data.picks) ? data.picks : [];
        setSemanticAlternativesForIngredient(ingredient.id, picks);
      } catch {
        if (!cancelled) setSemanticAlternativesForIngredient(ingredient.id, []);
      } finally {
        if (!cancelled) setDefaultSemanticLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    storeId,
    searchScope,
    debouncedCatalogQuery,
    ingredient.id,
    ingredient.name,
    setSemanticAlternativesForIngredient,
  ]);

  /** Typed search: full storefront catalog (semantic + lexical), independent of the default pick list. */
  useEffect(() => {
    if (!open || !storeId || searchScope !== 'shop') {
      setSearchCatalogPicks(null);
      setCatalogSearchLoading(false);
      return;
    }
    if (debouncedCatalogQuery.length < 2) {
      setSearchCatalogPicks(null);
      setCatalogSearchLoading(false);
      return;
    }
    const q = debouncedCatalogQuery;
    let cancelled = false;
    setCatalogSearchLoading(true);
    void (async () => {
      try {
        const params = new URLSearchParams({
          store_id: storeId,
          q,
          barcoded_limit: String(CATALOG_SEARCH_LIMIT),
          storefront_limit: String(CATALOG_SEARCH_LIMIT),
          semantic: '1',
        });
        const res = await fetch(`/api/stores/catalog?${params.toString()}`, {
          credentials: 'include',
        });
        const data = (await res.json()) as {
          barcoded?: { products?: CatalogBarcodedProductJson[] };
          storefront?: { products?: CatalogStorefrontProductJson[] };
        };
        if (cancelled) return;
        if (!res.ok) {
          setSearchCatalogPicks([]);
          return;
        }
        const storefrontRaw = data?.storefront?.products;
        const storefrontPicks = Array.isArray(storefrontRaw)
          ? storefrontRaw.map((row) => catalogStorefrontRowToShoppingPick(row))
          : [];
        const barcodedRaw = data?.barcoded?.products;
        const barcodedPicks = Array.isArray(barcodedRaw)
          ? barcodedRaw.map((row) => catalogBarcodedRowToShoppingPick(row))
          : [];
        const picks = mergeShoppingPicksByKey(storefrontPicks, barcodedPicks);
        setSearchCatalogPicks(picks);
      } catch {
        if (!cancelled) setSearchCatalogPicks([]);
      } finally {
        if (!cancelled) setCatalogSearchLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, storeId, searchScope, debouncedCatalogQuery]);

  useEffect(() => {
    if (!open || !storageAuthenticated) {
      setStoragePicks([]);
      setStorageLoading(false);
      return;
    }
    let cancelled = false;
    setStorageLoading(true);
    void (async () => {
      try {
        const res = await fetch('/api/pantry/inventory-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ q: debouncedCatalogQuery, limit: DISPLAY_LIMIT }),
        });
        const data = (await res.json()) as {
          items?: { label: string; quantity: number; unit: string; source: 'pantry' | 'shelf' }[];
        };
        if (cancelled) return;
        if (!res.ok) {
          setStoragePicks([]);
          return;
        }
        const items = Array.isArray(data.items) ? data.items : [];
        setStoragePicks(items.map((row, i) => storageInventoryItemToPick(row, i)));
      } catch {
        if (!cancelled) setStoragePicks([]);
      } finally {
        if (!cancelled) setStorageLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, storageAuthenticated, debouncedCatalogQuery]);

  const semanticExtras = bridge.semanticAlternativesByIngredientId[ingredient.id];

  const mergedDefaultShopPicks = useMemo(
    () =>
      mergeShoppingPicksByKey(
        shopCandidatesFromLine(previewLine),
        semanticExtras ?? []
      ),
    [previewLine, semanticExtras]
  );

  const mainListPicks = useMemo(() => {
    if (searchScope === 'storage') {
      return mergeShoppingPicksByKey(
        restoredStoragePick ? [restoredStoragePick] : [],
        storagePicks.slice(0, DISPLAY_LIMIT)
      );
    }
    if (debouncedCatalogQuery.length >= 2) {
      const shopPicks = searchCatalogPicks ?? [];
      const matchedStorage = storagePicks.slice(0, DISPLAY_LIMIT);
      // Keep matched storage rows visible when typed product search is active.
      return mergeShoppingPicksByKey(
        restoredStoragePick ? [restoredStoragePick] : [],
        matchedStorage,
        shopPicks
      ).slice(0, DISPLAY_LIMIT * 2);
    }
    return mergeShoppingPicksByKey(
      restoredStoragePick ? [restoredStoragePick] : [],
      mergedDefaultShopPicks.slice(0, DISPLAY_LIMIT),
      storagePicks.slice(0, DISPLAY_LIMIT)
    );
  }, [
    searchScope,
    storagePicks,
    debouncedCatalogQuery,
    searchCatalogPicks,
    mergedDefaultShopPicks,
    restoredStoragePick,
  ]);

  const offShopLabel = catalogQuery.trim() || ingredient.name.trim() || 'Not from this shop';
  const offShopPick = useMemo(
    () => buildOffShopProductPick(ingredient.id, offShopLabel),
    [ingredient.id, offShopLabel]
  );
  const offShopKey = productPickKey(offShopPick);

  const showBadge =
    !matchLoading &&
    tone !== 'neutral' &&
    (tone === 'sufficient' || tone === 'short' || tone === 'none');

  const hasStorageLines = Boolean(matchRow && matchRow.storage_lines.length > 0);

  const rejectStorageMatch = useCallback(async () => {
    if (!storageAuthenticated) return;
    try {
      const res = await fetch('/api/recipes/storage-match-rejection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ingredient_id: ingredient.id }),
      });
      if (res.ok) {
        setOffShopPickForIngredient(ingredient.id, null);
        clearProductPickForIngredient(ingredient.id);
        onStorageMatchRejected?.();
      }
    } catch {
      /* ignore */
    }
  }, [
    storageAuthenticated,
    ingredient.id,
    onStorageMatchRejected,
    setOffShopPickForIngredient,
    clearProductPickForIngredient,
  ]);

  const onPickShop = useCallback(
    (pick: ShoppingProductPick) => {
      const pickedKey = productPickKey(pick);
      setProductPickForIngredient(ingredient.id, productPickKey(pick));
      if (!pick.off_shop && !pick.storage_line_key) {
        const existing = semanticExtras ?? [];
        const next = mergeShoppingPicksByKey(existing, [pick]);
        if (!next.some((c) => productPickKey(c) === pickedKey)) {
          next.push(pick);
        }
        setSemanticAlternativesForIngredient(ingredient.id, next);
      }
      if (pick.off_shop) {
        setOffShopPickForIngredient(ingredient.id, pick);
      } else if (pick.storage_line_key) {
        // Persist selected storage row details so other recipe UI can reflect linked storage item.
        setOffShopPickForIngredient(ingredient.id, pick);
      } else {
        setOffShopPickForIngredient(ingredient.id, null);
      }
      const loggable =
        storeId &&
        !pick.off_shop &&
        !pick.storage_line_key &&
        (!!pick.ean?.trim() || !!pick.retailer_catalog_product_id?.trim());
      if (loggable) {
        logIngredientProductPickClient({
          storeId: storeId!,
          recipeId: recipeId?.trim() ? recipeId : null,
          ingredientId: ingredient.id,
          ingredientNameSnapshot: ingredient.name,
          productNameSnapshot: pick.name,
          storeProductEan: pick.ean?.trim() || null,
          retailerCatalogProductId: pick.retailer_catalog_product_id?.trim() || null,
          source: 'ingredient_badge',
        });
      }
      setOpen(false);
    },
    [
      setProductPickForIngredient,
      setOffShopPickForIngredient,
      ingredient.id,
      ingredient.name,
      storeId,
      recipeId,
      semanticExtras,
      setSemanticAlternativesForIngredient,
    ]
  );

  const storageList =
    matchRow && matchRow.storage_lines.length > 0 ? (
      <ul className="min-w-0 flex-1 space-y-1 text-sm text-ink">
        {matchRow.storage_lines.map((sl, i) => (
          <li key={`${sl.label}-${i}`} className="flex flex-wrap gap-x-1">
            <span className="font-medium tabular-nums">
              {sl.quantity}
              {sl.unit ? ` ${sl.unit}` : ''}
            </span>
            <span className="text-ink-muted">{sl.label}</span>
            <span className="text-xs text-ink-muted">({sl.source})</span>
          </li>
        ))}
      </ul>
    ) : matchRow?.matched ? (
      <p className="text-sm text-ink-muted">
        {matchRow.always_available
          ? 'Assumed kitchen staple (water).'
          : 'Matched to storage.'}
      </p>
    ) : null;

  const storageBlock =
    storageList || matchRow?.matched ? (
      <div className="flex max-h-[min(28vh,200px)] min-w-0 gap-1 overflow-y-auto overscroll-contain">
        {storageList}
        {hasStorageLines ? (
          <div className="flex shrink-0 flex-col gap-0.5 pt-0.5">
            <button
              type="button"
              title={
                searchScope === 'storage'
                  ? 'Search store products instead'
                  : 'Search your pantry & shelf'
              }
              aria-pressed={searchScope === 'storage'}
              onClick={() =>
                setSearchScope((s) => (s === 'shop' ? 'storage' : 'shop'))
              }
              className={`rounded-md p-1 text-ink-muted hover:bg-black/[0.06] hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical ${
                searchScope === 'storage' ? 'bg-botanical/15 text-ink' : ''
              }`}
            >
              <IconArrowsRightLeft className="block" />
            </button>
            <button
              type="button"
              title="Wrong match — buy from shop instead"
              onClick={() => void rejectStorageMatch()}
              className="rounded-md p-1 text-ink-muted hover:bg-red-600/10 hover:text-red-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical"
            >
              <IconX className="block" />
            </button>
          </div>
        ) : null}
      </div>
    ) : null;

  const defaultKey = previewLine?.best_product
    ? productPickKey(previewLine.best_product)
    : '';
  const currentPickKey = overrideKey !== undefined ? overrideKey : defaultKey;

  const searchInputClasses =
    'w-full rounded-lg border border-border-subtle bg-white px-2.5 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical';

  const listBusy =
    searchScope === 'shop'
      ? debouncedCatalogQuery.length >= 2
        ? catalogSearchLoading
        : defaultSemanticLoading
      : storageLoading;

  const shopPickerColumn =
    searchScope === 'storage' && !storageAuthenticated ? (
      <p className="text-sm text-ink-muted">Sign in to search your storage.</p>
    ) : (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-border-subtle pb-2">
          {searchScope === 'shop' && !storeId ? (
            <p className="mb-2 text-xs text-ink-muted">Pick a store in settings for shelf search.</p>
          ) : null}
          <input
            type="search"
            value={catalogQuery}
            onChange={(e) => {
              const v = e.target.value;
              setCatalogQuery(v);
              if (offShopKey === (currentPickKey ?? '').trim()) {
                const p = buildOffShopProductPick(
                  ingredient.id,
                  v.trim() || ingredient.name.trim() || 'Not from this shop'
                );
                setOffShopPickForIngredient(ingredient.id, p);
                setProductPickForIngredient(ingredient.id, productPickKey(p));
              }
            }}
            aria-label={searchScope === 'storage' ? 'Search storage' : 'Search store products'}
            placeholder={
              searchScope === 'storage'
                ? 'Filter pantry & shelf…'
                : 'Search products + storage…'
            }
            disabled={searchScope === 'shop' && !storeId}
            className={`${searchInputClasses} disabled:cursor-not-allowed disabled:opacity-50`}
            autoComplete="off"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2">
          {listBusy ? (
            <div className="py-6" aria-busy="true" />
          ) : (
            <>
              {mainListPicks.length > 0 ? (
                <ul className="space-y-1 pr-1">
                  {mainListPicks.map((cand, idx) => {
                    const key = productPickKey(cand);
                    const rid = `ing-shop-${ingredient.id}-${key}-${idx}`;
                    const checked = key === (currentPickKey ?? '').trim();
                    const hidePrice = !!(cand.off_shop || cand.storage_line_key);
                    return (
                      <li key={rid}>
                        <label
                          htmlFor={rid}
                          className={`flex cursor-pointer gap-2 rounded-lg border px-2 py-1.5 text-sm ${
                            checked
                              ? 'border-botanical bg-soft-blue/50'
                              : 'border-border-subtle hover:bg-black/[0.03]'
                          }`}
                        >
                          <input
                            id={rid}
                            type="radio"
                            name={`ing-shop-${ingredient.id}`}
                            checked={checked}
                            onChange={() => onPickShop(cand)}
                            className="mt-0.5"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="font-medium text-ink block leading-snug">
                              {cand.name}
                            </span>
                            {!hidePrice ? (
                              <span className="text-xs text-ink-muted">
                                {cand.price_huf != null
                                  ? `~${Math.round(cand.price_huf)} Ft`
                                  : '—'}
                                {cand.ean?.trim() ? ` · ${cand.ean.trim()}` : ''}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <div className="mt-2 border-t border-border-subtle pt-2">
                <label
                  htmlFor={`offshop-${ingredient.id}`}
                  className={`flex cursor-pointer gap-2 rounded-lg border px-2 py-1.5 text-sm ${
                    offShopKey === (currentPickKey ?? '').trim()
                      ? 'border-botanical bg-soft-blue/50'
                      : 'border-border-subtle hover:bg-black/[0.03]'
                  }`}
                >
                  <input
                    id={`offshop-${ingredient.id}`}
                    type="radio"
                    name={`ing-shop-${ingredient.id}`}
                    checked={offShopKey === (currentPickKey ?? '').trim()}
                    onChange={() => {
                      const p = buildOffShopProductPick(ingredient.id, offShopLabel);
                      setOffShopPickForIngredient(ingredient.id, p);
                      setProductPickForIngredient(ingredient.id, productPickKey(p));
                    }}
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-ink block leading-snug">
                      Not in this shop
                    </span>
                    <span className="mt-1 block text-xs text-ink-muted">
                      Uses your current search text.
                    </span>
                  </span>
                </label>
              </div>
            </>
          )}
        </div>
      </div>
    );

  const showPickerSection = tone !== 'sufficient' || searchScope === 'storage';
  const shopSection =
    !showPickerSection ? null : (
      <div className="mt-3 flex h-72 min-h-0 flex-col border-t border-border-subtle pt-3">
        {shopPickerColumn}
      </div>
    );

  const panelInner = (
    <div className="flex max-h-[min(70vh,440px)] min-h-0 flex-col overflow-hidden p-4">
      <span id={headingId} className="sr-only">
        {ingredient.name}
      </span>
      {storageBlock ? <div className="shrink-0">{storageBlock}</div> : null}
      {shopSection}
    </div>
  );

  if (!showBadge) return null;

  const toneKey = tone as Exclude<StorageCoverageTone, 'neutral'>;

  const desktopPopover = open && !narrow && (
    <div
      ref={popoverRef}
      className="absolute left-0 top-full z-50 mt-2 w-[min(100vw-2rem,22rem)] rounded-xl border border-border-subtle bg-paper shadow-lg"
      role="dialog"
      aria-labelledby={headingId}
    >
      {panelInner}
    </div>
  );

  const mobileModal = open && narrow && (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/45 p-3 sm:items-center"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        ref={popoverRef}
        className="relative flex max-h-[min(85vh,520px)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border-subtle bg-paper shadow-xl"
        role="dialog"
        aria-labelledby={headingId}
      >
        {panelInner}
      </div>
    </div>
  );

  return (
    <>
      <span className="relative inline-flex items-baseline align-baseline">
        <button
          ref={btnRef}
          type="button"
          className={BADGE_BY_TONE[toneKey]}
          aria-expanded={open}
          aria-haspopup="dialog"
          title={ingredient.name}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="min-w-0 truncate">{ingredient.name}</span>
        </button>
        {desktopPopover}
      </span>
      {mobileModal}
    </>
  );
}
