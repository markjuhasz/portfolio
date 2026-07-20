'use client';

import { useCallback, useEffect, useState } from 'react';
import KeyNutrientsPer100gTraffic, {
  hasAnyPer100gNutrient,
} from '@/components/nutrition/KeyNutrientsPer100gTraffic';

type BarcodedRow = {
  ean: string;
  name: string;
  nutriscore_grade: string | null;
  price_huf: number | null;
  aisle_category: string | null;
};

type StoreNutrition = {
  energy_kj: number | null;
  energy_kcal: number | null;
  fat_g: number | null;
  saturated_fat_g: number | null;
  carbs_g: number | null;
  sugar_g: number | null;
  fiber_g: number | null;
  protein_g: number | null;
  salt_g: number | null;
};

type StorefrontRow = {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  image_url: string | null;
  /** ROKSH internal /kinalat/termek/{id} — stable ingest key */
  source_url: string;
  /** Public PDP or search fallback (see lib/retail/aldi-storefront-url.ts) */
  storefront_url: string;
  seo_category_slug?: string | null;
  seo_product_slug?: string | null;
  last_seen_at: string;
  barcode_hint: string | null;
  price: string | number | null;
  currency: string | null;
  promo_price: string | number | null;
  nutrition?: StoreNutrition | null;
  /** Nutri-Score 2023 from DB (computed from nutrition snapshot) */
  nutriscore_grade?: 'a' | 'b' | 'c' | 'd' | 'e' | null;
};

type CatalogSearchMeta = {
  grocery_kind_filter: string;
  search_raw_used: boolean;
  semantic_requested: boolean;
  semantic_applied: boolean;
  semantic_reason: string | null;
};

type CatalogResponse = {
  chain: string | null;
  region: string | null;
  scope?: string;
  search?: CatalogSearchMeta;
  barcoded: {
    products: BarcodedRow[];
    total: number;
    limit: number;
    offset: number;
  };
  storefront: {
    products: StorefrontRow[];
    total: number;
    limit: number;
    offset: number;
  } | null;
};

const PAGE = 10;

type Props = {
  storeId: string;
  storeLabel?: string;
};

function formatHuf(n: string | number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  const num = typeof n === 'string' ? Number(n) : n;
  if (Number.isNaN(num)) return '—';
  return `${Math.round(num).toLocaleString('hu-HU')} Ft`;
}

function toFiniteNumber(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function StorefrontNutritionBlock({ n }: { n: StoreNutrition | null | undefined }) {
  if (!n) return null;
  const values = {
    energy_kj: toFiniteNumber(n.energy_kj),
    energy_kcal: toFiniteNumber(n.energy_kcal),
    fat_g: toFiniteNumber(n.fat_g),
    saturated_fat_g: toFiniteNumber(n.saturated_fat_g),
    carbs_g: toFiniteNumber(n.carbs_g),
    sugars_g: toFiniteNumber(n.sugar_g),
    fiber_g: toFiniteNumber(n.fiber_g),
    protein_g: toFiniteNumber(n.protein_g),
    salt_g: toFiniteNumber(n.salt_g),
  };
  if (!hasAnyPer100gNutrient(values)) return null;

  return (
    <details className="mt-1.5 w-full max-w-md text-left">
      <summary className="cursor-pointer list-none text-xs font-medium text-botanical hover:underline select-none [&::-webkit-details-marker]:hidden">
        Show nutrition details
      </summary>
      <div className="mt-2 border-l-2 border-border-subtle pl-2">
        <KeyNutrientsPer100gTraffic values={values} nutrientTrafficSummary />
      </div>
    </details>
  );
}

export default function StoreCatalogBrowser({ storeId, storeLabel }: Props) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [semanticMode, setSemanticMode] = useState(false);
  const [groceryKind, setGroceryKind] = useState<
    'groceries' | 'food_drink' | 'unknown' | 'all'
  >('groceries');
  const [searchRaw, setSearchRaw] = useState(false);
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [bcOff, setBcOff] = useState(0);
  const [sfOff, setSfOff] = useState(0);
  const [bcPageDraft, setBcPageDraft] = useState('1');
  const [sfPageDraft, setSfPageDraft] = useState('1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pantryAddingId, setPantryAddingId] = useState<string | null>(null);
  const [pantryMsg, setPantryMsg] = useState<Record<string, string>>({});
  const [pantryErr, setPantryErr] = useState<Record<string, string>>({});

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(q.trim());
      setBcOff(0);
      setSfOff(0);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setBcOff(0);
    setSfOff(0);
  }, [storeId, semanticMode, groceryKind, searchRaw]);

  const load = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        store_id: storeId,
        barcoded_limit: String(PAGE),
        barcoded_offset: String(bcOff),
        storefront_limit: String(PAGE),
        storefront_offset: String(sfOff),
      });
      if (debounced.length > 0) params.set('q', debounced);
      if (semanticMode) params.set('semantic', '1');
      if (groceryKind !== 'groceries') params.set('grocery_kind', groceryKind);
      if (searchRaw) params.set('search_raw', '1');
      const res = await fetch(`/api/stores/catalog?${params}`, {
        credentials: 'include',
      });
      const json = (await res.json().catch(() => ({}))) as CatalogResponse & {
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || 'Could not load catalog');
        setData(null);
        return;
      }
      setData(json);
    } catch {
      setError('Network error');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [storeId, debounced, bcOff, sfOff, semanticMode, groceryKind, searchRaw]);

  useEffect(() => {
    void load();
  }, [load]);

  const addStorefrontToPantry = async (p: StorefrontRow) => {
    setPantryErr((e) => {
      const n = { ...e };
      delete n[p.id];
      return n;
    });
    setPantryMsg((m) => {
      const n = { ...m };
      delete n[p.id];
      return n;
    });
    setPantryAddingId(p.id);
    try {
      const res = await fetch('/api/pantry', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          retailer_catalog_product_id: p.id,
          custom_label: p.name,
          quantity: 1,
          unit: 'pcs',
          location: 'pantry',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPantryErr((e) => ({
          ...e,
          [p.id]: json.error || 'Could not add to storage',
        }));
        return;
      }
      setPantryMsg((m) => ({
        ...m,
        [p.id]: 'Added to storage — open Storage to view details.',
      }));
    } catch {
      setPantryErr((e) => ({ ...e, [p.id]: 'Network error' }));
    } finally {
      setPantryAddingId(null);
    }
  };

  const barcoded = data?.barcoded;
  const storefront = data?.storefront;
  const bc = barcoded?.products ?? [];
  const bcTotal = barcoded?.total ?? 0;
  const sf = storefront?.products ?? [];
  const sfTotal = storefront?.total ?? 0;
  const bcPages = Math.max(1, Math.ceil(bcTotal / PAGE));
  const sfPages = Math.max(1, Math.ceil(sfTotal / PAGE));
  const bcPage = Math.floor(bcOff / PAGE) + 1;
  const sfPage = Math.floor(sfOff / PAGE) + 1;

  useEffect(() => {
    setBcPageDraft(String(bcPage));
  }, [bcPage]);

  useEffect(() => {
    setSfPageDraft(String(sfPage));
  }, [sfPage]);

  return (
    <section
      id="store-catalog-browse"
      className="rounded-xl border border-border-subtle bg-white overflow-hidden"
    >
      <details open className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-ink bg-black/[0.02] hover:bg-black/[0.04] [&::-webkit-details-marker]:hidden">
          <span>
            Chain catalog
            {data?.chain ? (
              <span className="font-normal text-ink-muted">
                {' '}
                · {data.chain}
                {data.region ? ` · ${data.region}` : ''}
              </span>
            ) : null}
            {storeLabel ? (
              <span className="font-normal text-ink-muted">
                {' '}
                (store: {storeLabel})
              </span>
            ) : null}
          </span>
          <span className="text-ink-muted font-normal">
            {bcTotal + sfTotal > 0
              ? `${bcTotal} EAN · ${sfTotal} storefront`
              : '—'}
          </span>
        </summary>
        <div className="p-4 space-y-6 border-t border-border-subtle">
          <p className="text-xs text-ink-muted">
            Lists are <strong className="text-ink">per retail chain</strong>, not per shop. Any
            Aldi (or other chain) location uses the same curated and scraped data.{' '}
            <strong className="text-ink">Imported barcodes</strong> come from{' '}
            <code className="text-[0.65rem] bg-black/[0.04] px-1 rounded">
              data/budapest-chains/*.json
            </code>{' '}
            plus Open Food Facts (
            <code className="text-[0.65rem] bg-black/[0.04] px-1 rounded">
              npm run import-products
            </code>
            ).{' '}
            <strong className="text-ink">Storefront snapshot</strong> rows come from chain
            ingestion (
            <code className="text-[0.65rem] bg-black/[0.04] px-1 rounded">
              npm run aldi:run
            </code>
            ) in <code className="text-[0.65rem] bg-black/[0.04] px-1 rounded">retailer_catalog_*</code>
            — prices are snapshots, not live stock.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <label className="flex flex-col gap-1 text-xs text-ink-muted min-w-[140px]">
              <span className="font-medium text-ink">Grocery scope</span>
              <select
                value={groceryKind}
                onChange={(e) =>
                  setGroceryKind(
                    e.target.value as
                      | 'groceries'
                      | 'food_drink'
                      | 'unknown'
                      | 'all'
                  )
                }
                className="rounded-lg border border-border-subtle bg-paper px-2 py-1.5 text-sm text-ink"
              >
                <option value="groceries">Edible groceries (default)</option>
                <option value="food_drink">Food &amp; drink only</option>
                <option value="unknown">Unclassified only</option>
                <option value="all">Everything (incl. non-food)</option>
              </select>
            </label>
            <label className="inline-flex flex-col gap-1 text-sm text-ink cursor-pointer select-none sm:max-w-md">
              <span className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={semanticMode}
                  onChange={(e) => setSemanticMode(e.target.checked)}
                  className="rounded border-border-subtle text-botanical focus:ring-botanical"
                  title="When on: storefront results rank by vector similarity to your search (multilingual synonyms). When off: text/substring match on names and fields only."
                />
                Semantic search
              </span>
              <span className="text-xs font-normal text-ink-muted leading-snug pl-7 sm:pl-0">
                On: ranks Aldi storefront rows by the same stored embeddings used when building
                shopping lists from recipes. Off: only lexical filters (LIKE on name, EN name, slugs,
                etc.); no embedding call for the storefront grid.
              </span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer select-none">
              <input
                type="checkbox"
                checked={searchRaw}
                onChange={(e) => setSearchRaw(e.target.checked)}
                className="rounded border-border-subtle text-botanical focus:ring-botanical"
              />
              Search inside raw scrape (slow)
            </label>
          </div>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by name, brand, barcode, or product/category slug…"
            className="w-full rounded-lg border border-border-subtle bg-paper px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            aria-label="Filter catalog by name"
          />
          {data?.search?.semantic_requested &&
          !data.search.semantic_applied &&
          data.search.semantic_reason ? (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-2">
              Semantic mode was requested but lexical search was used instead (
              {data.search.semantic_reason}). Run{' '}
              <code className="text-[0.65rem]">npm run db:apply-026</code> and{' '}
              <code className="text-[0.65rem]">npm run retailer:backfill-embeddings</code>{' '}
              after setting Cloudflare credentials.
            </p>
          ) : null}
          {loading ? (
            <p className="text-sm text-ink-muted">Loading…</p>
          ) : error ? (
            <p className="text-sm text-red-700">{error}</p>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">
                    Imported barcodes (EAN){' '}
                    <span className="font-normal text-ink-muted">
                      ({bcTotal} SKU{bcTotal === 1 ? '' : 's'})
                    </span>
                  </h3>
                  {bcTotal > PAGE ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <button
                        type="button"
                        disabled={bcOff <= 0}
                        onClick={() => setBcOff((o) => Math.max(0, o - PAGE))}
                        className="rounded border border-border-subtle px-2 py-1 disabled:opacity-40 hover:bg-black/[0.03]"
                      >
                        Previous
                      </button>
                      <span>
                        Page {bcPage} / {bcPages}
                      </span>
                      <button
                        type="button"
                        disabled={bcOff + PAGE >= bcTotal}
                        onClick={() => setBcOff((o) => o + PAGE)}
                        className="rounded border border-border-subtle px-2 py-1 disabled:opacity-40 hover:bg-black/[0.03]"
                      >
                        Next
                      </button>
                      <label className="flex items-center gap-1 ml-1">
                        <span className="text-ink-muted">Go to</span>
                        <input
                          type="number"
                          min={1}
                          max={bcPages}
                          value={bcPageDraft}
                          onChange={(e) => setBcPageDraft(e.target.value)}
                          className="w-12 rounded border border-border-subtle bg-paper px-1 py-0.5 text-ink tabular-nums"
                          aria-label="Barcode list page number"
                        />
                        <button
                          type="button"
                          className="rounded border border-border-subtle px-2 py-0.5 hover:bg-black/[0.03]"
                          onClick={() => {
                            const p = parseInt(bcPageDraft, 10);
                            if (!Number.isFinite(p)) return;
                            const clamped = Math.min(Math.max(1, p), bcPages);
                            setBcOff((clamped - 1) * PAGE);
                          }}
                        >
                          Go
                        </button>
                      </label>
                    </div>
                  ) : null}
                </div>
                {bc.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    No imported SKUs for this chain — run{' '}
                    <code className="text-xs bg-black/[0.04] px-1 rounded">
                      npm run import-products
                    </code>
                    .
                  </p>
                ) : (
                  <ul className="max-h-72 overflow-y-auto divide-y divide-border-subtle text-sm border border-border-subtle rounded-lg">
                    {bc.map((p) => (
                      <li
                        key={p.ean}
                        className="px-3 py-2 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between"
                      >
                        <span className="text-ink font-medium">{p.name}</span>
                        <span className="text-xs text-ink-muted shrink-0">
                          {p.aisle_category ? `${p.aisle_category} · ` : ''}
                          EAN {p.ean}
                          {p.nutriscore_grade
                            ? ` · ${p.nutriscore_grade.toUpperCase()}`
                            : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {storefront !== null ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Storefront snapshot{' '}
                      <span className="font-normal text-ink-muted">
                        ({sfTotal} item{sfTotal === 1 ? '' : 's'})
                      </span>
                    </h3>
                    {sfTotal > PAGE ? (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        <button
                          type="button"
                          disabled={sfOff <= 0}
                          onClick={() => setSfOff((o) => Math.max(0, o - PAGE))}
                          className="rounded border border-border-subtle px-2 py-1 disabled:opacity-40 hover:bg-black/[0.03]"
                        >
                          Previous
                        </button>
                        <span>
                          Page {sfPage} / {sfPages}
                        </span>
                        <button
                          type="button"
                          disabled={sfOff + PAGE >= sfTotal}
                          onClick={() => setSfOff((o) => o + PAGE)}
                          className="rounded border border-border-subtle px-2 py-1 disabled:opacity-40 hover:bg-black/[0.03]"
                        >
                          Next
                        </button>
                        <label className="flex items-center gap-1 ml-1">
                          <span className="text-ink-muted">Go to</span>
                          <input
                            type="number"
                            min={1}
                            max={sfPages}
                            value={sfPageDraft}
                            onChange={(e) => setSfPageDraft(e.target.value)}
                            className="w-12 rounded border border-border-subtle bg-paper px-1 py-0.5 text-ink tabular-nums"
                            aria-label="Storefront snapshot page number"
                          />
                          <button
                            type="button"
                            className="rounded border border-border-subtle px-2 py-0.5 hover:bg-black/[0.03]"
                            onClick={() => {
                              const p = parseInt(sfPageDraft, 10);
                              if (!Number.isFinite(p)) return;
                              const clamped = Math.min(Math.max(1, p), sfPages);
                              setSfOff((clamped - 1) * PAGE);
                            }}
                          >
                            Go
                          </button>
                        </label>
                      </div>
                    ) : null}
                  </div>
                  {sf.length === 0 ? (
                    <p className="text-sm text-ink-muted">
                      No scraped products yet for this chain — run the Aldi pipeline (
                      <code className="text-xs bg-black/[0.04] px-1 rounded">
                        npm run aldi:discover
                      </code>{' '}
                      →{' '}
                      <code className="text-xs bg-black/[0.04] px-1 rounded">
                        aldi:fetch-categories
                      </code>{' '}
                      →{' '}
                      <code className="text-xs bg-black/[0.04] px-1 rounded">
                        aldi:fetch-products
                      </code>
                      , or <code className="text-xs bg-black/[0.04] px-1 rounded">npm run aldi:run</code>
                      ).
                    </p>
                  ) : (
                    <ul className="max-h-72 overflow-y-auto divide-y divide-border-subtle text-sm border border-border-subtle rounded-lg">
                      {sf.map((p) => (
                        <li
                          key={p.id}
                          className="px-3 py-2 flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between gap-x-4"
                        >
                          <div className="min-w-0">
                            <a
                              href={p.storefront_url ?? p.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-ink font-medium hover:text-botanical hover:underline"
                            >
                              {p.name}
                            </a>
                            {p.brand ? (
                              <span className="text-xs text-ink-muted block">{p.brand}</span>
                            ) : null}
                            <span className="text-xs text-ink-muted block">
                              {p.category ? `${p.category} · ` : ''}
                              {p.barcode_hint ? `EAN ${p.barcode_hint} · ` : ''}
                              snapshot
                              {p.nutriscore_grade
                                ? ` · Nutri ${p.nutriscore_grade.toUpperCase()}`
                                : ''}
                            </span>
                            <StorefrontNutritionBlock n={p.nutrition} />
                          </div>
                          <div className="text-xs shrink-0 text-right text-ink-muted space-y-1">
                            <div className="text-ink">
                              {p.price != null && String(p.price) !== ''
                                ? formatHuf(p.price)
                                : '—'}
                            </div>
                            {p.promo_price != null &&
                            String(p.promo_price) !== '' &&
                            Number(p.promo_price) > 0 ? (
                              <div className="text-botanical font-medium">
                                Promo {formatHuf(p.promo_price)}
                              </div>
                            ) : null}
                            <button
                              type="button"
                              disabled={pantryAddingId === p.id}
                              onClick={() => void addStorefrontToPantry(p)}
                              className="block w-full sm:w-auto ml-auto rounded-lg border border-border-subtle bg-paper px-2 py-1 text-[0.7rem] font-medium text-ink hover:bg-black/[0.04] disabled:opacity-50"
                            >
                              {pantryAddingId === p.id ? 'Adding…' : 'Add to storage'}
                            </button>
                            {pantryErr[p.id] ? (
                              <p className="text-red-700 text-[0.65rem] max-w-[12rem]">
                                {pantryErr[p.id]}
                              </p>
                            ) : null}
                            {pantryMsg[p.id] ? (
                              <p className="text-botanical text-[0.65rem] max-w-[12rem]">
                                {pantryMsg[p.id]}
                              </p>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>
      </details>
    </section>
  );
}
