'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import UnitInput from '@/components/UnitInput';
import ProductNutritionInsight, {
  type InsightProductShape,
} from '@/components/pantry/ProductNutritionInsight';
import { displayPantryName } from '@/components/pantry/display';
import { buildPer100gFromNutriments } from '@/lib/pantry/per-100g-nutriments';
import { buildHealthSummary } from '@/lib/mappers/product.mapper';
import type { NormalizedProduct } from '@/lib/schemas/product.schema';
import type { RetailerCatalogPantryPayload } from '@/lib/pantry/retailer-catalog-payload';
import type { PantryItem, PantryLocation } from '@/lib/types/database';
import {
  PANTRY_LOCATION_ORDER,
  PANTRY_LOCATION_LABEL,
} from '@/lib/pantry/locations';

const LOCATIONS = PANTRY_LOCATION_ORDER;
const LOC_LABEL = PANTRY_LOCATION_LABEL;

function retailerRowsToNutriments(
  rows: NonNullable<RetailerCatalogPantryPayload>['rows']
): Record<string, number> {
  const v: Record<string, number> = {};
  for (const r of rows) {
    if (r.value == null || !Number.isFinite(r.value)) continue;
    switch (r.key) {
      case 'energy_kj':
        v['energy-kj_100g'] = r.value;
        break;
      case 'energy_kcal':
        v['energy-kcal_100g'] = r.value;
        break;
      case 'fat_g':
        v.fat_100g = r.value;
        break;
      case 'saturated_fat_g':
        v['saturated-fat_100g'] = r.value;
        break;
      case 'carbs_g':
        v.carbohydrates_100g = r.value;
        break;
      case 'sugar_g':
        v.sugars_100g = r.value;
        break;
      case 'fiber_g':
        v.fiber_100g = r.value;
        break;
      case 'protein_g':
        v.proteins_100g = r.value;
        break;
      case 'salt_g':
        v.salt_100g = r.value;
        break;
      default:
        break;
    }
  }
  return v;
}

function normalizedToInsight(np: NormalizedProduct): InsightProductShape {
  return {
    name: np.name,
    brand: np.brand,
    image_url: np.image_url,
    quantity_label: np.quantity,
    ecoscore_grade: np.ecoscore_grade ?? null,
    nutriscore_grade: np.nutriscore_grade,
    nova_group: np.nova_group,
    health_summary: np.health_summary,
    per_100g_nutrition: buildPer100gFromNutriments(
      (np.nutriments_json ?? {}) as Record<string, unknown>
    ),
    additives_tags: np.additives_tags,
    allergens_tags: np.allergens_tags,
    ingredients_text: np.ingredients_text,
  };
}

function retailerCatalogToInsight(
  retailerCatalog: NonNullable<RetailerCatalogPantryPayload>
): InsightProductShape {
  const nutriments = retailerRowsToNutriments(retailerCatalog.rows);
  const healthSummary = buildHealthSummary({
    name: retailerCatalog.name_en || retailerCatalog.name_hu,
    nutriscore_grade: retailerCatalog.nutriscore_grade
      ? retailerCatalog.nutriscore_grade.toUpperCase()
      : null,
    nova_group: null,
    additives_tags: [],
    allergens_tags: [],
    nutriments,
    ingredients_text: null,
  });

  return {
    name: retailerCatalog.name_en || retailerCatalog.name_hu,
    brand: retailerCatalog.brand,
    image_url: null,
    quantity_label: `Per ${retailerCatalog.basis}`,
    ecoscore_grade: null,
    nutriscore_grade: retailerCatalog.nutriscore_grade
      ? retailerCatalog.nutriscore_grade.toUpperCase()
      : null,
    nova_group: null,
    health_summary: healthSummary,
    per_100g_nutrition: nutriments,
    additives_tags: [],
    allergens_tags: [],
    ingredients_text: null,
  };
}

export default function PantryItemDetailClient({ id }: { id: string }) {
  const router = useRouter();
  const [item, setItem] = useState<PantryItem | null>(null);
  const [normalized, setNormalized] = useState<NormalizedProduct | null>(null);
  const [retailerCatalog, setRetailerCatalog] =
    useState<RetailerCatalogPantryPayload>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('');
  const [location, setLocation] = useState<PantryLocation>('pantry');
  const [bestBefore, setBestBefore] = useState('');
  const [notes, setNotes] = useState('');
  const [customLabel, setCustomLabel] = useState('');

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/pantry/${id}`, { credentials: 'include' });
      if (res.status === 401) {
        setError('Sign in to view this item.');
        setItem(null);
        return;
      }
      if (res.status === 404) {
        setError('Item not found.');
        setItem(null);
        return;
      }
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to load');
      }
      const data = await res.json();
      const row = data.item as PantryItem | null;
      const np = data.normalized_product as NormalizedProduct | null;
      const rc = data.retailer_catalog as RetailerCatalogPantryPayload | null | undefined;
      setItem(row);
      setNormalized(np);
      setRetailerCatalog(rc ?? null);
      if (row) {
        setQuantity(String(row.quantity));
        setUnit(row.unit?.trim() ? row.unit : 'pcs');
        setLocation(row.location);
        setBestBefore(row.best_before ? row.best_before.slice(0, 10) : '');
        setNotes(row.notes || '');
        setCustomLabel(row.custom_label || '');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
      setItem(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    const q = parseFloat(quantity);
    if (!Number.isFinite(q) || q <= 0) {
      alert('Quantity must be a positive number.');
      return;
    }
    if (!unit.trim()) {
      alert('Select a unit.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/pantry/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          quantity: q,
          unit,
          location,
          best_before: bestBefore.trim() ? bestBefore : null,
          notes: notes.trim() || null,
          custom_label: item.ingredient_id ? undefined : customLabel.trim() || null,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Save failed');
      setItem(j.item as PantryItem);
      setNormalized(j.normalized_product as NormalizedProduct | null);
      setRetailerCatalog((j.retailer_catalog as RetailerCatalogPantryPayload | null) ?? null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!item) return;
    const name = displayPantryName(item);
    if (!confirm(`Remove ${name} from storage?`)) return;
    const res = await fetch(`/api/pantry/${id}`, { method: 'DELETE', credentials: 'include' });
    if (!res.ok) {
      alert('Could not remove');
      return;
    }
    router.push('/fridge');
    router.refresh();
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-ink-muted">Loading…</div>
    );
  }

  if (error || !item) {
    return (
      <div className="max-w-4xl mx-auto pb-8 px-4">
        <p className="text-red-800">{error || 'Not found'}</p>
        <Link href="/fridge" className="mt-4 inline-block text-orange-700 font-medium">
          ← Back to storage
        </Link>
      </div>
    );
  }

  const displayName = displayPantryName(item);
  const insight = normalized ? normalizedToInsight(normalized) : null;
  const retailerInsight = retailerCatalog ? retailerCatalogToInsight(retailerCatalog) : null;

  return (
    <div className="max-w-4xl mx-auto pb-10 px-4">
      <Link
        href="/fridge"
        className="inline-block text-sm font-medium text-orange-700 hover:text-orange-800 mb-4"
      >
        ← Back to storage
      </Link>

      <h1 className="font-display text-2xl font-bold text-ink tracking-tight">{displayName}</h1>
      {item.ingredient_category && (
        <p className="text-sm text-gray-500 capitalize mt-1">{item.ingredient_category}</p>
      )}

      {insight ? (
        <section className="mt-6 bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-4">
            Product & nutrition
          </h2>
          <ProductNutritionInsight product={insight} />
        </section>
      ) : (
        <p className="mt-4 text-sm text-gray-600 rounded-lg border border-dashed border-gray-200 bg-gray-50 p-4">
          No linked barcode product details. Edit quantities and notes below — scan a barcode when
          adding items to get Nutri-Score, NOVA, and nutrient breakdown.
        </p>
      )}

      {retailerCatalog ? (
        <section className="mt-6 bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-4">
            Store catalog snapshot
          </h2>
          {retailerInsight ? (
            <ProductNutritionInsight product={retailerInsight} />
          ) : (
            <p className="text-sm text-gray-500 mb-4">
              No per-100 nutrition values were stored for this snapshot yet.
            </p>
          )}
          {retailerCatalog.nutriscore_score != null ? (
            <p className="mt-3 text-xs text-gray-500">
              Nutri-Score backend value: {retailerCatalog.nutriscore_score}
            </p>
          ) : null}
          <a
            href={retailerCatalog.storefront_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block mt-4 text-sm font-medium text-orange-700 hover:text-orange-800"
          >
            Open product page (Aldi) →
          </a>
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-3">
          Edit in your storage
        </h2>
        <form onSubmit={save} className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4">
          {!item.ingredient_id && (
            <div>
              <label className="block text-sm font-medium text-gray-800 mb-1">Label</label>
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-800 mb-1">Quantity</label>
              <input
                type="text"
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-800 mb-1">Unit</label>
              <UnitInput
                id="pantry-item-unit"
                value={unit}
                onChange={setUnit}
                className="w-full"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1">Location</label>
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value as PantryLocation)}
              className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
            >
              {LOCATIONS.map((l) => (
                <option key={l} value={l}>
                  {LOC_LABEL[l]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1">Best before</label>
            <input
              type="date"
              value={bestBefore}
              onChange={(e) => setBestBefore(e.target.value)}
              className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="bg-orange-600 text-white px-5 py-2 rounded-lg font-medium text-sm disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            <button
              type="button"
              onClick={remove}
              className="text-red-700 font-medium text-sm px-3 py-2 rounded-lg hover:bg-red-50"
            >
              Remove from storage
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
