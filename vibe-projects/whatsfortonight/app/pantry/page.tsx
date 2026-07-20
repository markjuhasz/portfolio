'use client';

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useShell } from '@/lib/shell/context';
import StorageContextPanel from '@/components/shell/StorageContextPanel';
import { displayPantryName } from '@/components/pantry/display';
import ProductNutritionInsight from '@/components/pantry/ProductNutritionInsight';
import type { InsightProductShape } from '@/components/pantry/ProductNutritionInsight';
import QuickAddModal from '@/components/pantry/QuickAddModal';
import ExpiringAlert from '@/components/pantry/ExpiringAlert';
import type { PantryLocation } from '@/lib/types/database';
import type { PantryItem } from '@/lib/types/database';
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
} from '@dnd-kit/core';
import DraggablePantryRow, { parsePantryDragId } from '@/components/pantry/DraggablePantryRow';
import DroppableStorageSection, {
  parsePantryDropId,
} from '@/components/pantry/DroppableStorageSection';
import {
  PANTRY_LOCATION_ORDER,
  PANTRY_LOCATION_LABEL,
} from '@/lib/pantry/locations';
import { effectiveNutriLetter, isLowNutriLetter } from '@/lib/pantry/effective-nutri-letter';

function buildDefaultVisibleFilters(): Record<PantryLocation, boolean> {
  return Object.fromEntries(
    PANTRY_LOCATION_ORDER.map((l) => [l, true])
  ) as Record<PantryLocation, boolean>;
}

type StarterItem = {
  ingredient_name: string;
  default_quantity: number;
  default_unit: string;
  default_location: string;
};

type StarterStatus = {
  showBanner: boolean;
  applied: boolean;
  dismissed: boolean;
  items: StarterItem[];
};

function PantryPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setUtility } = useShell();
  const [visibleFilters, setVisibleFilters] =
    useState<Record<PantryLocation, boolean>>(buildDefaultVisibleFilters);
  const [allItems, setAllItems] = useState<PantryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickLocation, setQuickLocation] = useState<PantryLocation>('pantry');
  const [bulkText, setBulkText] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [expiringCount, setExpiringCount] = useState(0);
  const [eanInput, setEanInput] = useState('');
  const [eanBusy, setEanBusy] = useState(false);
  const [eanBundle, setEanBundle] = useState<{
    ean: string;
    insight: InsightProductShape;
  } | null>(null);
  const [eanTargetLocation, setEanTargetLocation] = useState<PantryLocation>('pantry');
  const [starterBusy, setStarterBusy] = useState(false);
  const [starterStatus, setStarterStatus] = useState<StarterStatus | null>(null);
  const [healthFilter, setHealthFilter] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [storageNameDebounced, setStorageNameDebounced] = useState('');
  useEffect(() => {
    if (searchParams.get('tab') === 'shopping') {
      router.replace('/shopping/list');
    }
  }, [searchParams, router]);

  const loadItems = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/pantry', {
        credentials: 'include',
      });
      if (res.status === 401) {
        setError('Please sign in to manage your pantry.');
        setAllItems([]);
        return;
      }
      if (res.status === 503) {
        const j = await res.json().catch(() => ({}));
        setError(
          typeof j.hint === 'string'
            ? j.hint
            : j.error || 'Pantry tables missing — run migrations on your database.'
        );
        setAllItems([]);
        return;
      }
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to load pantry');
      }
      const data = await res.json();
      setAllItems((data.items || []) as PantryItem[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
      setAllItems([]);
    }
  }, []);

  const loadStarterStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/pantry/starter/status', { credentials: 'include' });
      if (!res.ok) {
        setStarterStatus(null);
        return;
      }
      const data = (await res.json()) as StarterStatus;
      setStarterStatus(data);
    } catch {
      setStarterStatus(null);
    }
  }, []);

  const groupedByLocation = useMemo(() => {
    const sortBucket = (arr: PantryItem[]) => {
      if (!healthFilter) return arr;
      return [...arr].sort((a, b) => {
        const la = isLowNutriLetter(effectiveNutriLetter(a)) ? 0 : 1;
        const lb = isLowNutriLetter(effectiveNutriLetter(b)) ? 0 : 1;
        return la - lb;
      });
    };

    const buckets = PANTRY_LOCATION_ORDER.reduce(
      (acc, loc) => {
        acc[loc] = [];
        return acc;
      },
      {} as Record<PantryLocation, PantryItem[]>
    );

    const q = storageNameDebounced.trim().toLowerCase();
    for (const item of allItems) {
      if (!visibleFilters[item.location]) continue;
      if (q) {
        const label = displayPantryName(item).toLowerCase();
        if (!label.includes(q)) continue;
      }
      buckets[item.location].push(item);
    }

    for (const loc of PANTRY_LOCATION_ORDER) {
      buckets[loc] = sortBucket(buckets[loc]);
    }
    return buckets;
  }, [allItems, visibleFilters, healthFilter, storageNameDebounced]);

  const loadExpiring = useCallback(async () => {
    try {
      const res = await fetch('/api/pantry/expiring?days=7', { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      setExpiringCount(data.count ?? 0);
    } catch {
      setExpiringCount(0);
    }
  }, []);

  const onStorageNameDebounced = useCallback((query: string) => {
    setStorageNameDebounced(query);
  }, []);

  const toggleLocationFilter = useCallback((loc: PantryLocation) => {
    setVisibleFilters((prev) => {
      const next = { ...prev, [loc]: !prev[loc] };
      const anyOn = PANTRY_LOCATION_ORDER.some((l) => next[l]);
      if (!anyOn) return prev;
      return next;
    });
  }, []);

  useEffect(() => {
    setUtility(
      <StorageContextPanel
        visibleFilters={visibleFilters}
        toggleLocationFilter={toggleLocationFilter}
        healthFilter={healthFilter}
        onHealthFilterChange={setHealthFilter}
        onNameFilterDebounced={onStorageNameDebounced}
      />
    );
    return () => setUtility(null);
  }, [
    setUtility,
    visibleFilters,
    healthFilter,
    toggleLocationFilter,
    onStorageNameDebounced,
  ]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await loadItems();
      await loadExpiring();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadItems]);

  useEffect(() => {
    void loadStarterStatus();
  }, [loadStarterStatus]);

  const openQuickAdd = (loc: PantryLocation) => {
    setQuickLocation(loc);
    setQuickOpen(true);
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/pantry/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      alert('Failed to delete');
      return;
    }
    await loadItems();
    await loadExpiring();
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over) return;

      const draggedId = parsePantryDragId(String(active.id));
      if (!draggedId) return;

      let targetLoc: PantryLocation | null = parsePantryDropId(String(over.id));
      if (!targetLoc) {
        const overItemId = parsePantryDragId(String(over.id));
        if (overItemId) {
          targetLoc = allItems.find((i) => i.id === overItemId)?.location ?? null;
        }
      }
      if (!targetLoc) return;

      const row = allItems.find((i) => i.id === draggedId);
      if (!row || row.location === targetLoc) return;

      const prev = allItems;
      setAllItems((items) =>
        items.map((i) => (i.id === draggedId ? { ...i, location: targetLoc! } : i))
      );

      try {
        const res = await fetch(`/api/pantry/${draggedId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ location: targetLoc }),
        });
        if (!res.ok) throw new Error('Move failed');
        await loadExpiring();
      } catch {
        setAllItems(prev);
        alert('Could not move item. Try again.');
      }
    },
    [allItems, loadExpiring]
  );

  const handleBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkText.trim()) return;
    setBulkSubmitting(true);
    try {
      const res = await fetch('/api/pantry/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          text: bulkText,
          default_location: 'pantry',
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Bulk add failed');
      }
      setBulkText('');
      setShowBulk(false);
      await loadItems();
      await loadExpiring();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Bulk add failed');
    } finally {
      setBulkSubmitting(false);
    }
  };

  const handleEanLookup = async () => {
    const ean = eanInput.replace(/\D/g, '');
    if (ean.length < 8) {
      alert(
        'Enter a valid barcode with at least 8 digits (EAN/UPC).\n\nRemove spaces or dashes if you pasted from elsewhere.'
      );
      return;
    }
    setEanBusy(true);
    setEanBundle(null);
    try {
      const res = await fetch(`/api/pantry/lookup-ean?ean=${encodeURIComponent(ean)}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));

      const formatMsg = () => {
        const parts = [data.error, data.hint].filter(
          (x: unknown) => typeof x === 'string' && x.trim().length > 0
        ) as string[];
        return parts.join('\n\n');
      };

      if (!res.ok) {
        const msg = formatMsg() || 'Lookup failed';
        alert(msg);
        return;
      }

      const p = data.product;
      if (!p?.ean || !p.health_summary) {
        alert(formatMsg() || 'Unexpected response from server.');
        return;
      }
      const insight: InsightProductShape = {
        name: p.name,
        brand: p.brand ?? null,
        image_url: p.image_url ?? null,
        quantity_label: p.quantity_label ?? null,
        ecoscore_grade: p.ecoscore_grade ?? null,
        nutriscore_grade: p.nutriscore_grade ?? null,
        nova_group: p.nova_group ?? null,
        health_summary: p.health_summary,
        per_100g_nutrition: p.per_100g_nutrition ?? {},
        additives_tags: p.additives_tags ?? [],
        allergens_tags: p.allergens_tags ?? [],
        ingredients_text: p.ingredients_text ?? null,
      };
      setEanBundle({ ean: p.ean, insight });

      if (data.catalogSaved === false && (data.error || data.hint)) {
        alert(
          [data.error || 'Product found but not saved to catalog', data.hint]
            .filter(Boolean)
            .join('\n\n')
        );
      }
    } catch {
      alert(
        'Could not complete lookup (network or server error).\n\nCheck your connection and try again.'
      );
    } finally {
      setEanBusy(false);
    }
  };

  const addEanToPantry = async () => {
    if (!eanBundle) return;
    const res = await fetch('/api/pantry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        custom_label: eanBundle.insight.name,
        store_product_ean: eanBundle.ean,
        quantity: 1,
        unit: 'pcs',
        location: eanTargetLocation,
        health_score: null,
      }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      alert(j.error || 'Failed to add');
      return;
    }
    const data = await res.json().catch(() => ({}));
    const newId = data.item?.id as string | undefined;
    setEanInput('');
    setEanBundle(null);
    await loadItems();
    await loadExpiring();
    if (newId) {
      router.push(`/fridge/${newId}`);
    }
  };

  const dismissStarter = async () => {
    setStarterBusy(true);
    try {
      const res = await fetch('/api/pantry/starter/dismiss', {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Could not dismiss');
      }
      await loadStarterStatus();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed');
    } finally {
      setStarterBusy(false);
    }
  };

  const applyStarter = async () => {
    setStarterBusy(true);
    try {
      const res = await fetch('/api/pantry/starter', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      if (data.skipped) {
        alert('Starter kit was already added.');
      } else {
        alert(`Added ${data.count} staples to your storage. Remove anything you do not have.`);
      }
      await loadItems();
      await loadExpiring();
      await loadStarterStatus();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed');
    } finally {
      setStarterBusy(false);
    }
  };

  const starterDescription = useMemo(() => {
    const items = starterStatus?.items;
    if (!items?.length) return null;
    const names = items.map((i) => i.ingredient_name);
    const preview = names.slice(0, 5).join(', ');
    const rest = names.length - 5;
    const tail = rest > 0 ? `, and ${rest} more` : '';
    return `Includes ${preview}${tail} — each with a suggested quantity, unit, and storage spot (fridge, pantry, or freezer). You can edit or remove anything after adding.`;
  }, [starterStatus?.items]);

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="text-ink-muted" role="status">
          Loading…
        </div>
      </div>
    );
  }

  const anyFilterOn = PANTRY_LOCATION_ORDER.some((l) => visibleFilters[l]);
  const hasAnyStored = allItems.length > 0;
  const visibleCount = PANTRY_LOCATION_ORDER.reduce((n, l) => n + groupedByLocation[l].length, 0);
  const searchActive = storageNameDebounced.trim().length > 0;

  return (
    <div className="max-w-4xl mx-auto pb-4">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Storage</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Everything in one place — on wide screens use the right panel to search and filter by
            storage spot; on smaller screens the same controls appear below after you scroll.
          </p>
          <p className="mt-2 text-sm">
            <Link href="/shopping/list" className="font-medium text-botanical hover:underline">
              Shopping list
            </Link>
            {' · '}
            <Link href="/shopping/shop" className="font-medium text-botanical hover:underline">
              Store catalog (Shop)
            </Link>
            <span className="text-ink-muted"> — under Shopping in the menu.</span>
          </p>
          <p className="mt-2 text-sm">
            <Link
              href="/browse/discovery?from=fridge&focus=pantry"
              className="font-medium text-botanical hover:underline"
            >
              Discover pantry-first recipes
            </Link>
            <span className="text-ink-muted"> — curated alternatives based on what you already have.</span>
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4 text-red-900 text-sm">
          {error}
        </div>
      )}

      <ExpiringAlert count={expiringCount} />

          {starterStatus?.showBanner && starterDescription && (
            <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 mb-4 shadow-sm">
              <h2 className="font-semibold text-teal-950">Kitchen basics</h2>
              <p className="mt-2 text-sm text-teal-900">{starterDescription}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={applyStarter}
                  disabled={starterBusy}
                  className="bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
                >
                  {starterBusy ? 'Working…' : 'Add to my storage'}
                </button>
                <button
                  type="button"
                  onClick={dismissStarter}
                  disabled={starterBusy}
                  className="bg-white border border-teal-300 text-teal-900 px-4 py-2 rounded-lg text-sm font-medium hover:bg-teal-100/50 disabled:opacity-50"
                >
                  Not now
                </button>
              </div>
            </div>
          )}

          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragEnd={handleDragEnd}
          >
            <div id="pantry-items" className="space-y-8">
              {!anyFilterOn && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-950">
                  Turn on at least one storage filter (right panel on wide screens) to see items.
                </div>
              )}
              {anyFilterOn && hasAnyStored && visibleCount === 0 && (
                <div className="bg-white rounded-xl p-8 text-center border border-gray-200 text-gray-700">
                  {searchActive ? (
                    <>
                      No items match that search. Try different wording or clear the search field in
                      the panel on the right (or below on smaller screens).
                    </>
                  ) : (
                    <>
                      All items are hidden by your filters. Turn a storage type back on in the panel
                      to see it.
                    </>
                  )}
                </div>
              )}
              {anyFilterOn && !(hasAnyStored && visibleCount === 0) &&
                PANTRY_LOCATION_ORDER.map((loc) => {
                  if (!visibleFilters[loc]) return null;
                  const sectionItems = groupedByLocation[loc];
                  return (
                    <DroppableStorageSection key={loc} location={loc}>
                      <section aria-labelledby={`storage-head-${loc}`}>
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-3">
                          <h2
                            id={`storage-head-${loc}`}
                            className="text-lg font-semibold text-gray-900"
                          >
                            {PANTRY_LOCATION_LABEL[loc]}
                          </h2>
                          <button
                            type="button"
                            onClick={() => openQuickAdd(loc)}
                            className="text-sm font-medium text-orange-700 hover:text-orange-800 self-start sm:self-auto"
                          >
                            + Add ingredient
                          </button>
                        </div>
                        {sectionItems.length === 0 ? (
                          <div className="min-h-[4rem] rounded-xl border border-dashed border-gray-200 bg-white/80 p-6 text-center text-gray-600 text-sm">
                            Nothing in {PANTRY_LOCATION_LABEL[loc]} yet. Drag items here or add
                            one.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {sectionItems.map((item) => (
                              <DraggablePantryRow
                                key={item.id}
                                item={item as PantryItem & Record<string, unknown>}
                                onDelete={handleDelete}
                                lowHealthFirst={healthFilter}
                              />
                            ))}
                          </div>
                        )}
                      </section>
                    </DroppableStorageSection>
                  );
                })}
            </div>
          </DndContext>

          <div className="bg-white rounded-xl border border-gray-200 p-4 mt-8 shadow-sm">
            <h2 className="font-semibold text-gray-900 mb-2">Barcode (EAN)</h2>
            <p className="text-xs text-gray-600 mb-2">
              Looks up Open Food Facts and saves Nutri-Score when available.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={eanInput}
                onChange={(e) => setEanInput(e.target.value)}
                className="flex-1 min-w-[12rem] border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
                placeholder="EAN / barcode"
              />
              <button
                type="button"
                onClick={handleEanLookup}
                disabled={eanBusy}
                className="bg-slate-700 text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
              >
                {eanBusy ? '…' : 'Lookup'}
              </button>
            </div>
            {eanBundle && (
              <div className="mt-4 space-y-4 rounded-xl border border-gray-200 bg-gray-50/80 p-4">
                <ProductNutritionInsight product={eanBundle.insight} compact />
                <div className="flex flex-wrap items-center gap-2 text-sm pt-1 border-t border-gray-200">
                  <span className="text-gray-600">Add to</span>
                  {PANTRY_LOCATION_ORDER.map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setEanTargetLocation(l)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium ${
                        eanTargetLocation === l
                          ? 'bg-orange-600 text-white'
                          : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                      }`}
                    >
                      {PANTRY_LOCATION_LABEL[l]}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={addEanToPantry}
                  className="bg-orange-600 text-white px-4 py-2 rounded-lg text-sm font-medium"
                >
                  Add to storage
                </button>
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-gray-200 pt-4">
            <button
              type="button"
              onClick={() => setShowBulk(!showBulk)}
              className="text-sm text-gray-600 hover:text-gray-900 underline underline-offset-2"
            >
              {showBulk ? 'Hide bulk add' : 'Bulk add (paste a list)'}
            </button>
            {showBulk && (
              <form
                onSubmit={handleBulk}
                className="bg-white rounded-xl border border-gray-200 p-4 mt-3 shadow-sm"
              >
                <h2 className="font-semibold text-gray-900 mb-2">Bulk add</h2>
                <p className="text-sm text-gray-600 mb-2">
                  One line per item, e.g. &quot;2 apples, 500g chicken breast, 1L milk&quot;. New
                  lines default to the pantry unless your text implies otherwise.
                </p>
                <textarea
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  rows={4}
                  className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900 text-sm"
                  placeholder="Paste a list…"
                />
                <button
                  type="submit"
                  disabled={bulkSubmitting}
                  className="mt-2 bg-gray-900 text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
                >
                  {bulkSubmitting ? 'Adding…' : 'Parse & add'}
                </button>
              </form>
            )}
          </div>

      <QuickAddModal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        defaultLocation={quickLocation}
        onCreated={() => {
          loadItems();
          loadExpiring();
        }}
      />
    </div>
  );
}

export default function PantryPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-4xl mx-auto py-16 text-center text-ink-muted" role="status">
          Loading…
        </div>
      }
    >
      <PantryPageContent />
    </Suspense>
  );
}
