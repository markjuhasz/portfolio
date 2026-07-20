'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import PageHeader from '@/components/shell/PageHeader';
import ShoppingList from '@/components/shop/ShoppingList';
import StoreCatalogBrowser from '@/components/shop/StoreCatalogBrowser';
import type { ShoppingLine } from '@/components/shop/ShoppingList';
import {
  getSelectedStore,
  setSelectedStore,
  type SelectedStorePreference,
} from '@/lib/app-preferences';

type NearbyStore = {
  id: string;
  name: string;
  chain: string | null;
  distance_m: number;
  lat: number;
  lng: number;
};

const BUDAPEST_CENTER = { lat: 47.4979, lng: 19.0402 };

function legacyChainToDbChain(chainId: string): string | null {
  const base = chainId.replace(/-hu$/i, '').toLowerCase();
  if (base === 'cba') return null;
  return base;
}

function pickStoreForPrefs(
  stores: NearbyStore[],
  pref: SelectedStorePreference
): NearbyStore | null {
  if (pref.storeId) {
    const byId = stores.find((s) => s.id === pref.storeId);
    if (byId) return byId;
  }
  const legacy = legacyChainToDbChain(pref.chainId);
  if (legacy) {
    const byChain = stores.find(
      (s) => (s.chain || '').toLowerCase() === legacy
    );
    if (byChain) return byChain;
  }
  return stores[0] ?? null;
}

export default function ShopClient() {
  const searchParams = useSearchParams();
  const fromPlan = searchParams.get('from') === 'plan';
  const planIdParam = searchParams.get('plan_id');

  const [nearby, setNearby] = useState<NearbyStore[]>([]);
  const [selected, setSelected] = useState<NearbyStore | null>(null);
  const [prefs, setPrefs] = useState<SelectedStorePreference | null>(null);
  const [shopping, setShopping] = useState<{
    groups: Record<string, ShoppingLine[]>;
    health_summary: {
      ab_percent: number | null;
      known_graded_lines: number;
      ab_lines: number;
    };
  } | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [loadingStores, setLoadingStores] = useState(true);
  const [loadingShop, setLoadingShop] = useState(false);
  const lastPersistedKey = useRef<string | null>(null);

  const loadNearby = useCallback(async () => {
    setLoadingStores(true);
    let lat = BUDAPEST_CENTER.lat;
    let lng = BUDAPEST_CENTER.lng;
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      await new Promise<void>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (p) => {
            lat = p.coords.latitude;
            lng = p.coords.longitude;
            resolve();
          },
          () => resolve(),
          { maximumAge: 60_000, timeout: 5000 }
        );
      });
    }
    try {
      const res = await fetch(
        `/api/stores/nearby?lat=${lat}&lng=${lng}&limit=12`,
        { credentials: 'include' }
      );
      if (!res.ok) throw new Error('Stores failed');
      const data = await res.json();
      const list = (data.stores || []) as NearbyStore[];
      setNearby(list);
      const p = getSelectedStore();
      setPrefs(p);
      const pick = pickStoreForPrefs(list, p);
      if (pick) {
        setSelected(pick);
        setSelectedStore({
          ...p,
          storeId: pick.id,
          chainId: `${pick.chain ?? 'store'}-hu`,
          label: pick.name.split(' ')[0] || pick.name,
        });
      }
    } catch {
      setNearby([]);
    } finally {
      setLoadingStores(false);
    }
  }, []);

  useEffect(() => {
    void loadNearby();
  }, [loadNearby]);

  const loadShopping = useCallback(async () => {
    if (!selected) return;
    setLoadingShop(true);
    setShopError(null);
    try {
      let planId = planIdParam?.trim() || '';
      if (!planId) {
        const r = await fetch('/api/meal-plans', { credentials: 'include' });
        if (r.ok) {
          const d = await r.json();
          planId = d.meal_plan?.id || '';
        }
      }
      if (!planId) {
        setShopping(null);
        setShopError(
          'No meal plan for this week yet — add meals in the planner first.'
        );
        return;
      }
      const r = await fetch(
        `/api/shopping/from-plan?plan_id=${encodeURIComponent(planId)}&store_id=${encodeURIComponent(selected.id)}`,
        { credentials: 'include' }
      );
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setShopping(null);
        setShopError(data.error || 'Could not build list');
        return;
      }
      setShopping({
        groups: data.groups || {},
        health_summary: data.health_summary || {
          ab_percent: null,
          known_graded_lines: 0,
          ab_lines: 0,
        },
      });

      const persistKey = `${planId}:${selected.id}`;
      if (lastPersistedKey.current !== persistKey) {
        lastPersistedKey.current = persistKey;
        void fetch('/api/shopping/persist-plan', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            plan_id: planId,
            store_id: selected.id,
          }),
        }).catch(() => {});
      }
    } catch {
      setShopError('Could not load shopping list');
      setShopping(null);
    } finally {
      setLoadingShop(false);
    }
  }, [selected, planIdParam]);

  useEffect(() => {
    if (fromPlan && selected) {
      void loadShopping();
    } else {
      setShopping(null);
      setShopError(null);
    }
  }, [fromPlan, selected, loadShopping]);

  const handleStoreChange = (id: string) => {
    const next = nearby.find((s) => s.id === id);
    if (!next || !prefs) return;
    setSelected(next);
    setSelectedStore({
      ...prefs,
      storeId: next.id,
      chainId: `${next.chain ?? 'store'}-hu`,
      label: next.name.split(' ')[0] || next.name,
    });
  };

  const mapHref =
    selected != null
      ? `https://www.openstreetmap.org/?mlat=${selected.lat}&mlon=${selected.lng}#map=16/${selected.lat}/${selected.lng}`
      : null;

  const plannerListSection =
    fromPlan && selected ? (
      <section
        className="rounded-xl border border-border-subtle bg-white p-4 shadow-sm"
        aria-labelledby="shop-list-heading"
      >
        <h2
          id="shop-list-heading"
          className="text-sm font-semibold text-ink mb-1"
        >
          Planner list (this store)
        </h2>
        <p className="text-xs text-ink-muted mb-4">
          Missing ingredients from your week, grouped by aisle. Check items to
          add matched products to storage.
        </p>
        {loadingShop ? (
          <p className="text-sm text-ink-muted">Building your list…</p>
        ) : shopError ? (
          <p className="text-sm text-ink-muted border border-border-subtle rounded-lg px-3 py-2">
            {shopError}
          </p>
        ) : shopping && Object.keys(shopping.groups).length === 0 ? (
          <p className="text-sm text-ink-muted border border-border-subtle rounded-lg px-3 py-2">
            Nothing to buy — your pantry already covers this plan&apos;s
            ingredients (or the plan has no recipes yet).
          </p>
        ) : shopping ? (
          <ShoppingList
            groups={shopping.groups}
            healthAbPercent={shopping.health_summary.ab_percent}
            storeId={selected.id}
          />
        ) : null}
      </section>
    ) : null;

  return (
    <div>
      <PageHeader
        title="Shop"
        description="Chain catalog for your selected store. Use Shopping list for saved lines; open from plan here for aisle-matched picks."
        action={
          <div className="flex flex-wrap gap-3 justify-end">
            <Link
              href="/shopping/list"
              className="text-sm font-medium text-botanical hover:underline"
            >
              Shopping list
            </Link>
            <Link
              href="/stores"
              className="text-sm font-medium text-botanical hover:underline"
            >
              Stores
            </Link>
            <Link
              href="/plan"
              className="text-sm font-medium text-botanical hover:underline"
            >
              Planner
            </Link>
          </div>
        }
      />

      {fromPlan ? (
        <p className="mb-6 text-sm text-ink-muted rounded-lg bg-soft-blue/40 px-4 py-3 border border-border-subtle">
          Built from your meal plan for the current week — missing ingredients
          only, matched to the selected store.
        </p>
      ) : null}

      <div className="mb-8 rounded-xl border border-border-subtle bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="store-select"
            className="text-xs font-semibold uppercase tracking-wide text-ink-muted"
          >
            Store (nearest first)
          </label>
          {selected && mapHref ? (
            <a
              href={mapHref}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-medium text-botanical hover:underline"
            >
              Map
            </a>
          ) : null}
        </div>
        {loadingStores ? (
          <p className="text-sm text-ink-muted">Loading stores…</p>
        ) : nearby.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No chain stores in the database yet. Run migration 012 and seed
            stores.
          </p>
        ) : (
          <select
            id="store-select"
            className="mt-1 w-full max-w-md rounded-lg border border-border-subtle bg-paper px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            value={selected?.id ?? ''}
            onChange={(e) => handleStoreChange(e.target.value)}
          >
            {nearby.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {(s.distance_m / 1000).toFixed(1)} km
                {s.chain ? ` · ${s.chain}` : ''}
              </option>
            ))}
          </select>
        )}
        {selected ? (
          <p className="text-xs text-ink-muted">
            Rough distance from your position (or Budapest centre if location is
            off).
          </p>
        ) : null}
      </div>

      {selected && nearby.length > 0 ? (
        <div
          className={
            fromPlan
              ? 'mb-10 flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:gap-10 lg:items-start'
              : 'mb-10 max-w-4xl mx-auto space-y-6'
          }
        >
          {fromPlan ? (
            <>
              <div className="min-w-0 order-2 lg:order-1 space-y-4">
                {plannerListSection}
              </div>
              <div className="min-w-0 order-1 lg:order-2">
                <StoreCatalogBrowser
                  storeId={selected.id}
                  storeLabel={selected.name}
                />
              </div>
            </>
          ) : (
            <>
              <StoreCatalogBrowser
                storeId={selected.id}
                storeLabel={selected.name}
              />
              <div className="rounded-xl border border-dashed border-border-subtle bg-white/60 px-4 py-5 text-sm text-ink-muted">
                <p>
                  Open the{' '}
                  <Link href="/plan" className="font-medium text-botanical underline">
                    planner
                  </Link>{' '}
                  and tap <strong>Build shopping list</strong> — planner-built
                  lines land on the{' '}
                  <Link
                    href="/shopping/list"
                    className="font-medium text-botanical underline"
                  >
                    Shopping list
                  </Link>{' '}
                  tab.
                </p>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
