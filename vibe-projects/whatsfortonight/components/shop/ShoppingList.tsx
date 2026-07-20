'use client';

import { useMemo, useState } from 'react';
import ProductCard from '@/components/shop/ProductCard';
import type { ShoppingLine } from '@/lib/shopping/from-plan';

export type { ShoppingLine } from '@/lib/shopping/from-plan';

type Props = {
  groups: Record<string, ShoppingLine[]>;
  healthAbPercent: number | null;
  /** Selected chain store — used when linking a checked line to `store_products`. */
  storeId: string;
};

const AISLE_ORDER = [
  'produce',
  'veg',
  'dairy',
  'meat',
  'protein',
  'bakery',
  'pantry',
  'drinks',
  'frozen',
  'other',
];

function sortAisles(keys: string[]): string[] {
  const rest = keys.filter((k) => !AISLE_ORDER.includes(k));
  const ordered = AISLE_ORDER.filter((k) => keys.includes(k));
  return [...ordered, ...rest.sort()];
}

export default function ShoppingList({
  groups,
  healthAbPercent,
  storeId,
}: Props) {
  const aisles = useMemo(() => sortAisles(Object.keys(groups)), [groups]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  /** After a successful POST, we skip re-adding if the user toggles off/on. */
  const [syncedToPantry, setSyncedToPantry] = useState<Record<string, boolean>>(
    {}
  );
  const [syncError, setSyncError] = useState<Record<string, string>>({});

  const toggleChecked = async (key: string, line: ShoppingLine) => {
    const isOn = !!checked[key];
    if (isOn) {
      setChecked((c) => ({ ...c, [key]: false }));
      return;
    }
    if (syncedToPantry[key]) {
      setChecked((c) => ({ ...c, [key]: true }));
      return;
    }

    setSyncError((e) => {
      const next = { ...e };
      delete next[key];
      return next;
    });

    const body: Record<string, unknown> = {
      custom_label:
        line.retailer_catalog_name_hu ??
        line.best_product?.name ??
        line.ingredient_name,
      quantity: line.quantity,
      unit: line.unit || '',
      location: 'pantry',
    };
    if (line.best_product) {
      body.store_product_ean = line.best_product.ean;
      body.store_product_store_id = storeId;
    }
    if (line.retailer_catalog_product_id) {
      body.retailer_catalog_product_id = line.retailer_catalog_product_id;
    }

    try {
      const res = await fetch('/api/pantry', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncError((e) => ({
          ...e,
          [key]:
            (data as { error?: string }).error || 'Could not add to pantry',
        }));
        return;
      }
      setSyncedToPantry((s) => ({ ...s, [key]: true }));
      setChecked((c) => ({ ...c, [key]: true }));
    } catch {
      setSyncError((e) => ({ ...e, [key]: 'Network error' }));
    }
  };

  return (
    <div className="space-y-4">
      {healthAbPercent != null ? (
        <p className="text-sm rounded-lg bg-soft-blue/40 border border-border-subtle px-4 py-3 text-ink">
          <span className="font-semibold text-botanical">
            {healthAbPercent}%
          </span>{' '}
          of graded picks are Nutri-Score A or B.
        </p>
      ) : (
        <p className="text-sm text-ink-muted rounded-lg border border-border-subtle px-4 py-3">
          Add store products to see a health summary (Nutri-Score from Open Food
          Facts).
        </p>
      )}

      {aisles.map((aisle) => {
        const lines = groups[aisle] ?? [];
        if (lines.length === 0) return null;
        return (
          <details
            key={aisle}
            open
            className="rounded-xl border border-border-subtle bg-white overflow-hidden group"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-ink bg-black/[0.02] hover:bg-black/[0.04] [&::-webkit-details-marker]:hidden">
              <span className="capitalize">{aisle.replace(/-/g, ' ')}</span>
              <span className="text-ink-muted font-normal">{lines.length}</span>
            </summary>
            <ul className="divide-y divide-border-subtle">
                {lines.map((line) => {
                  const checkedKey = `${aisle}:${line.ingredient_name}`;
                  const done = !!checked[checkedKey];
                  return (
                    <li key={checkedKey} className="px-4 py-3 space-y-2">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => void toggleChecked(checkedKey, line)}
                          className="mt-1 rounded border-border-subtle text-botanical focus:ring-botanical"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex justify-between gap-2">
                            <span
                              className={`font-medium text-ink ${done ? 'line-through opacity-60' : ''}`}
                            >
                              {line.ingredient_name}
                            </span>
                            <span className="text-xs text-ink-muted shrink-0">
                              {line.quantity} {line.unit}
                            </span>
                          </div>
                          {line.best_product ? (
                            <div className="mt-2">
                              <ProductCard
                                name={line.best_product.name}
                                priceHuf={line.best_product.price_huf}
                                nutriscore={line.best_product.nutriscore_grade}
                                inSeason={
                                  (line.best_product.seasonal_score ?? 0) >= 0.5
                                }
                                compact
                              />
                            </div>
                          ) : line.retailer_catalog_name_hu ? (
                            <div className="mt-2 space-y-1">
                              <p className="text-xs text-ink">
                                <span className="font-medium text-botanical">
                                  Storefront match
                                </span>{' '}
                                (from ingredient → catalog map):{' '}
                                <span className="break-words">
                                  {line.retailer_catalog_name_hu}
                                </span>
                              </p>
                              <p className="text-xs text-ink-muted">
                                No barcoded (EAN) product in your imported
                                store_products list matched yet — recipe names are
                                often English while shelf labels are Hungarian. We
                                now reuse the storefront title to search barcodes
                                too; expand imports if this stays empty (
                                <code className="text-[0.65rem] bg-black/[0.04] px-1 rounded">
                                  npm run import-products
                                </code>
                                ).
                              </p>
                            </div>
                          ) : (
                            <p className="mt-2 text-xs text-ink-muted">
                              No match yet: no ingredient id / storefront row and
                              no barcoded product title matched this line (
                              <a
                                href="#store-catalog-browse"
                                className="text-botanical underline font-medium"
                              >
                                browse catalog
                              </a>
                              ).
                            </p>
                          )}
                          {syncError[checkedKey] ? (
                            <p className="mt-1 text-xs text-red-700">
                              {syncError[checkedKey]}
                            </p>
                          ) : null}
                          {line.season_note ? (
                            <p className="mt-1 text-xs text-ink-muted">
                              {line.season_note}
                            </p>
                          ) : null}
                        </div>
                      </label>
                    </li>
                  );
                })}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
