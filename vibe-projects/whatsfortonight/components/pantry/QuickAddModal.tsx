'use client';

import { useState, useEffect } from 'react';
import UnitInput from '@/components/UnitInput';
import type { PantryLocation } from '@/lib/types/database';
import {
  PANTRY_LOCATION_ORDER,
  PANTRY_LOCATION_LABEL,
} from '@/lib/pantry/locations';

type AddTab = 'manual' | 'shop';

type NearbyStore = {
  id: string;
  name: string;
  chain: string | null;
  distance_m: number;
};

interface SearchIngredient {
  id: string;
  name: string;
  category: string;
  nutriscore_grade: string | null;
}

interface SearchProduct {
  store_id?: string;
  ean?: string;
  name: string;
  nutriscore_grade: string | null;
  price_huf?: number | null;
}

interface ChainOption {
  value: string;
  label: string;
  storeId: string;
}

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
  defaultLocation: PantryLocation;
  onCreated: () => void;
}

export default function QuickAddModal({
  open,
  onClose,
  defaultLocation,
  onCreated,
}: QuickAddModalProps) {
  const [addTab, setAddTab] = useState<AddTab>('manual');
  const [q, setQ] = useState('');
  const [ingredients, setIngredients] = useState<SearchIngredient[]>([]);
  const [shopProducts, setShopProducts] = useState<SearchProduct[]>([]);
  const [nearbyStores, setNearbyStores] = useState<NearbyStore[]>([]);
  const [loadingStores, setLoadingStores] = useState(false);
  const [selectedChain, setSelectedChain] = useState('');
  const [ingredientId, setIngredientId] = useState<string | null>(null);
  const [customLabel, setCustomLabel] = useState('');
  const [ean, setEan] = useState<string | null>(null);
  const [storeProductStoreId, setStoreProductStoreId] = useState<string | null>(
    null
  );
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [location, setLocation] = useState<PantryLocation>(defaultLocation);
  const [bestBefore, setBestBefore] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [shopSearchLoading, setShopSearchLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chainOptions: ChainOption[] = nearbyStores.reduce<ChainOption[]>((acc, store) => {
    const chainKey = (store.chain || 'store').trim().toLowerCase();
    if (!chainKey) return acc;
    if (acc.some((opt) => opt.value === chainKey)) return acc;
    acc.push({
      value: chainKey,
      label: store.chain ? store.chain : 'Store',
      storeId: store.id,
    });
    return acc;
  }, []);
  const selectedChainStoreId =
    chainOptions.find((opt) => opt.value === selectedChain)?.storeId ?? null;

  useEffect(() => {
    if (open) {
      setLocation(defaultLocation);
      setAddTab('manual');
      setQ('');
      setIngredients([]);
      setShopProducts([]);
      setIngredientId(null);
      setCustomLabel('');
      setEan(null);
      setStoreProductStoreId(null);
      setQuantity('1');
      setUnit('pcs');
      setBestBefore('');
      setNotes('');
      setError(null);
    }
  }, [open, defaultLocation]);

  useEffect(() => {
    if (!open || addTab !== 'manual' || q.trim().length < 1) {
      setIngredients([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/pantry/search?q=${encodeURIComponent(q.trim())}`,
          { credentials: 'include' }
        );
        if (!res.ok) return;
        const data = await res.json();
        setIngredients(data.ingredients || []);
      } catch {
        // ignore
      }
    }, 200);
    return () => clearTimeout(t);
  }, [q, open, addTab]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const loadStores = async () => {
      setLoadingStores(true);
      let lat = 47.4979;
      let lng = 19.0402;
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (p) => {
              lat = p.coords.latitude;
              lng = p.coords.longitude;
              resolve();
            },
            () => resolve(),
            { maximumAge: 120_000, timeout: 6000 }
          );
        });
      }
      try {
        const res = await fetch(`/api/stores/nearby?lat=${lat}&lng=${lng}&limit=12`, {
          credentials: 'include',
        });
        if (!res.ok) throw new Error('Could not load stores');
        const data = await res.json();
        if (cancelled) return;
        const stores = (Array.isArray(data.stores) ? data.stores : []) as NearbyStore[];
        setNearbyStores(stores);
        const firstChain = stores.find((s) => (s.chain || '').trim())?.chain?.trim().toLowerCase();
        if (firstChain) setSelectedChain(firstChain);
      } catch {
        if (!cancelled) {
          setNearbyStores([]);
          setSelectedChain('');
        }
      } finally {
        if (!cancelled) setLoadingStores(false);
      }
    };
    void loadStores();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || addTab !== 'shop') return;
    const query = q.trim();
    if (!selectedChainStoreId || query.length < 2) {
      setShopProducts([]);
      setShopSearchLoading(false);
      return;
    }
    let cancelled = false;
    setShopSearchLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/recipes/ingredient-semantic-picks', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            store_id: selectedChainStoreId,
            query,
            limit: 24,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setShopProducts([]);
          return;
        }
        setShopProducts(Array.isArray(data.picks) ? data.picks : []);
      } catch {
        if (!cancelled) setShopProducts([]);
      } finally {
        if (!cancelled) setShopSearchLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [open, addTab, q, selectedChainStoreId]);

  const pickIngredient = (ing: SearchIngredient) => {
    setIngredientId(ing.id);
    setCustomLabel('');
    setEan(null);
    setStoreProductStoreId(null);
    setQ(ing.name);
  };

  const pickProduct = (p: SearchProduct) => {
    setIngredientId(null);
    setCustomLabel(p.name);
    setEan(p.ean || null);
    setStoreProductStoreId(selectedChainStoreId || p.store_id);
    setQ(p.name);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const qty = parseFloat(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Enter a valid quantity');
      return;
    }
    if (!ingredientId && !customLabel.trim()) {
      setError('Pick an ingredient or enter a name');
      return;
    }
    if (addTab === 'manual' && ingredientId && customLabel.trim()) {
      setError('Clear search or use only catalog or only custom name');
      return;
    }
    if (!unit.trim()) {
      setError('Select a unit');
      return;
    }

    setLoading(true);
    try {
      const body: Record<string, unknown> = {
        quantity: qty,
        unit,
        location,
        notes: notes.trim() || null,
        best_before: bestBefore || null,
      };
      if (ingredientId) {
        body.ingredient_id = ingredientId;
        body.custom_label = null;
      } else {
        body.custom_label = customLabel.trim();
        body.ingredient_id = null;
      }
      if (ean) {
        body.store_product_ean = ean;
        if (storeProductStoreId) {
          body.store_product_store_id = storeProductStoreId;
        }
      }

      const res = await fetch('/api/pantry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to add');
      }
      onCreated();
      onClose();
      setIngredientId(null);
      setCustomLabel('');
      setEan(null);
      setStoreProductStoreId(null);
      setQ('');
      setQuantity('1');
      setUnit('pcs');
      setBestBefore('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-title"
    >
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="p-4 border-b border-gray-200 flex justify-between items-center">
          <h2 id="quick-add-title" className="text-lg font-bold text-gray-900">
            Quick add
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-600 hover:text-gray-900 px-2 py-1 rounded"
          >
            Close
          </button>
        </div>
        <form onSubmit={submit} className="p-4 space-y-4">
          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="inline-flex rounded-lg border border-gray-300 bg-white p-1">
            <button
              type="button"
              onClick={() => {
                setAddTab('manual');
                setError(null);
                setQ('');
                setShopProducts([]);
              }}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                addTab === 'manual'
                  ? 'bg-orange-600 text-white'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              Manual
            </button>
            <button
              type="button"
              onClick={() => {
                setAddTab('shop');
                setError(null);
                setQ('');
                setIngredients([]);
                setIngredientId(null);
                setCustomLabel('');
              }}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                addTab === 'shop'
                  ? 'bg-orange-600 text-white'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              Shop
            </button>
          </div>

          {addTab === 'shop' ? (
            <div>
              <label className="block text-sm font-medium text-gray-800 mb-1">
                Chain
              </label>
              {loadingStores ? (
                <p className="text-sm text-gray-600">Loading chains…</p>
              ) : chainOptions.length === 0 ? (
                <p className="text-sm text-red-700">No chains found.</p>
              ) : (
                <select
                  value={selectedChain}
                  onChange={(e) => {
                    setSelectedChain(e.target.value);
                    setCustomLabel('');
                    setEan(null);
                    setStoreProductStoreId(null);
                  }}
                  className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900 bg-white"
                >
                  {chainOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
              <p className="mt-1 text-xs text-gray-600">
                Search is chain-level. We use one representative store id behind the scenes.
              </p>
            </div>
          ) : null}

          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1">
              {addTab === 'manual'
                ? 'Search ingredient'
                : 'Search products in selected chain'}
            </label>
            <input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (!e.target.value) {
                  setIngredientId(null);
                  setEan(null);
                  setStoreProductStoreId(null);
                }
              }}
              className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
              placeholder="e.g. milk, pasta…"
              autoComplete="off"
            />
            {addTab === 'manual' && ingredients.length > 0 && (
              <ul className="mt-2 max-h-40 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100 text-sm">
                {ingredients.map((ing) => (
                  <li key={ing.id}>
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-blue-50"
                      onClick={() => pickIngredient(ing)}
                    >
                      <span className="font-medium">{ing.name}</span>
                      <span className="text-gray-500 text-xs ml-2">{ing.category}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {addTab === 'shop' && q.trim().length >= 2 ? (
              shopSearchLoading ? (
                <p className="mt-2 text-sm text-gray-600">Searching…</p>
              ) : (
                <ul className="mt-2 max-h-44 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100 text-sm">
                  {shopProducts.length > 0 ? (
                    shopProducts.map((p, idx) => (
                      <li key={`${p.ean || 'no-ean'}-${p.name}-${idx}`}>
                        <button
                          type="button"
                          className="w-full text-left px-3 py-2 hover:bg-green-50"
                          onClick={() => pickProduct(p)}
                        >
                          <span className="font-medium">{p.name}</span>
                          <span className="text-gray-500 text-xs ml-2">
                            {p.price_huf != null ? `~${Math.round(p.price_huf)} Ft` : 'No price'}
                            {p.ean ? ` · EAN ${p.ean}` : ''}
                          </span>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="px-3 py-2 text-gray-600">No products found.</li>
                  )}
                </ul>
              )
            ) : null}
          </div>

          {addTab === 'manual' && !ingredientId && (
            <div>
              <label className="block text-sm font-medium text-gray-800 mb-1">
                Custom name (if not using catalog pick)
              </label>
              <input
                type="text"
                value={customLabel}
                onChange={(e) => {
                  setCustomLabel(e.target.value);
                  setIngredientId(null);
                }}
                className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
                placeholder="Item name"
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
                id="quick-add-unit"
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
              {PANTRY_LOCATION_ORDER.map((loc) => (
                <option key={loc} value={loc}>
                  {PANTRY_LOCATION_LABEL[loc]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1">
              Best before (optional)
            </label>
            <input
              type="date"
              value={bestBefore}
              onChange={(e) => setBestBefore(e.target.value)}
              className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border-2 border-gray-300 rounded-lg px-3 py-2 text-gray-900"
              placeholder="half used, going bad…"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-orange-600 text-white font-medium py-2.5 rounded-lg hover:bg-orange-700 disabled:opacity-60"
          >
            {loading ? 'Adding…' : 'Add to pantry'}
          </button>
        </form>
      </div>
    </div>
  );
}
