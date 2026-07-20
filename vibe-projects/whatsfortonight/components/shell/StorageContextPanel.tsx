'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PantryLocation } from '@/lib/types/database';
import {
  PANTRY_LOCATION_ORDER,
  PANTRY_LOCATION_LABEL,
} from '@/lib/pantry/locations';

const NAME_FILTER_DEBOUNCE_MS = 220;

type PopularItem = { name: string; count: number };

export type StorageContextPanelProps = {
  visibleFilters: Record<PantryLocation, boolean>;
  toggleLocationFilter: (loc: PantryLocation) => void;
  healthFilter: boolean;
  onHealthFilterChange: (next: boolean) => void;
  onNameFilterDebounced: (query: string) => void;
};

export default function StorageContextPanel({
  visibleFilters,
  toggleLocationFilter,
  healthFilter,
  onHealthFilterChange,
  onNameFilterDebounced,
}: StorageContextPanelProps) {
  const [nameQuery, setNameQuery] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => {
      onNameFilterDebounced(nameQuery);
    }, NAME_FILTER_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [nameQuery, onNameFilterDebounced]);

  const [popular, setPopular] = useState<PopularItem[]>([]);
  const [popularSource, setPopularSource] = useState<
    'your_pantry' | 'community' | 'none' | null
  >(null);
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularError, setPopularError] = useState<string | null>(null);

  const loadPopular = useCallback(async () => {
    setPopularLoading(true);
    setPopularError(null);
    try {
      const res = await fetch('/api/pantry/popular', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      const raw = Array.isArray(data.items) ? (data.items as PopularItem[]) : [];
      setPopular(raw.slice(0, 5));
      setPopularSource(data.source ?? 'none');
    } catch (e) {
      setPopular([]);
      setPopularSource(null);
      setPopularError(e instanceof Error ? e.message : 'Could not load');
    } finally {
      setPopularLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPopular();
  }, [loadPopular]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
      <div>
        <h3 className="font-display text-sm font-semibold text-ink">Search &amp; filters</h3>
        <p className="mt-1 text-xs text-ink-muted leading-relaxed">
          Narrow the list in the center by name, storage spot, or Nutri-Score sort.
        </p>
      </div>

      <div className="space-y-2 shrink-0">
        <label htmlFor="storage-name-filter" className="text-xs font-semibold text-ink-muted">
          Search items
        </label>
        <input
          id="storage-name-filter"
          type="search"
          value={nameQuery}
          onChange={(e) => setNameQuery(e.target.value)}
          placeholder="e.g. milk, tomato…"
          autoComplete="off"
          className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical"
        />
      </div>

      <div className="space-y-2 shrink-0">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Show in list
        </span>
        <div className="flex flex-wrap gap-2">
          {PANTRY_LOCATION_ORDER.map((loc) => (
            <button
              key={loc}
              type="button"
              aria-pressed={visibleFilters[loc]}
              onClick={() => toggleLocationFilter(loc)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                visibleFilters[loc]
                  ? 'bg-orange-600 text-white'
                  : 'bg-white border border-border-subtle text-ink-muted line-through decoration-gray-400'
              }`}
            >
              {PANTRY_LOCATION_LABEL[loc]}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-ink cursor-pointer shrink-0">
        <input
          type="checkbox"
          checked={healthFilter}
          onChange={(e) => onHealthFilterChange(e.target.checked)}
          className="rounded border-border-subtle"
        />
        Low Nutri-Score first
      </label>

      <div className="mt-auto pt-4 border-t border-border-subtle shrink-0">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
          Popular ingredients
        </h4>
        {popularLoading ? (
          <p className="text-xs text-ink-muted" role="status">
            Loading…
          </p>
        ) : popularError ? (
          <p className="text-xs text-terracotta" role="alert">
            {popularError}{' '}
            <button type="button" onClick={() => void loadPopular()} className="text-botanical underline">
              Retry
            </button>
          </p>
        ) : popular.length === 0 ? (
          <p className="text-xs text-ink-muted">
            No popularity data yet. Add items to see what others stock often.
          </p>
        ) : (
          <ul className="space-y-1.5 text-xs text-ink">
            {popular.map((row) => (
              <li
                key={row.name}
                className="flex justify-between gap-2 rounded-md border border-border-subtle bg-white px-2 py-1.5"
              >
                <span className="font-medium truncate">{row.name}</span>
                <span className="text-ink-muted shrink-0">{row.count}×</span>
              </li>
            ))}
          </ul>
        )}
        {popularSource === 'your_pantry' ? (
          <p className="mt-2 text-[10px] text-ink-muted">Based on your storage labels.</p>
        ) : popularSource === 'community' ? (
          <p className="mt-2 text-[10px] text-ink-muted">Across all pantries (you have few items yet).</p>
        ) : null}
      </div>
    </div>
  );
}
