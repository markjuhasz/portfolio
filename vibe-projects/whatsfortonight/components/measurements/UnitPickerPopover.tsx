'use client';

import type { RefObject } from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getUnitsSortedByFrequency } from '@/lib/data/units';
import {
  canConvertUnits,
  displayLabelForUnit,
  measurementFamily,
  suggestedTargetUnits,
} from '@/lib/measurements';

const POPULAR_CANONICAL = [
  'ml',
  'cup',
  'tbsp',
  'tsp',
  'fl_oz',
  'g',
  'kg',
  'oz',
  'lb',
  'l',
  'qt',
] as const;

const POPULAR_SET = new Set<string>(POPULAR_CANONICAL);

function buildSelectableUnits(sourceUnitRaw: string): {
  value: string;
  label: string;
  popular: boolean;
}[] {
  const seen = new Set<string>();
  const out: { value: string; label: string; popular: boolean }[] = [];

  const push = (value: string, popular: boolean) => {
    const v = value.trim();
    if (!v || seen.has(v)) return;
    if (!canConvertUnits(sourceUnitRaw, v)) return;
    seen.add(v);
    out.push({
      value: v,
      label: displayLabelForUnit(v),
      popular,
    });
  };

  for (const p of POPULAR_CANONICAL) {
    push(p, true);
  }

  const fam = measurementFamily(sourceUnitRaw);
  for (const t of suggestedTargetUnits(sourceUnitRaw)) {
    push(t, POPULAR_SET.has(t));
  }

  if (fam === 'temperature') {
    return out;
  }

  if (fam === 'volume') {
    for (const t of ['g', 'kg', 'oz', 'lb']) push(t, false);
  }
  if (fam === 'mass') {
    for (const t of ['ml', 'l', 'cup', 'tbsp', 'tsp', 'fl_oz', 'dl', 'cl']) {
      push(t, false);
    }
  }

  for (const u of getUnitsSortedByFrequency()) {
    push(u.value, false);
  }

  out.sort((a, b) => {
    if (a.popular !== b.popular) return a.popular ? -1 : 1;
    return a.label.localeCompare(b.label);
  });

  return out;
}

type Props = {
  onClose: () => void;
  sourceUnitRaw: string;
  ingredientName?: string;
  onSelectTarget: (targetUnit: string) => void;
  onApplyMetricPreset: () => void;
  onApplyUsPreset: () => void;
  anchorRef: RefObject<HTMLElement | null>;
};

export default function UnitPickerPopover({
  onClose,
  sourceUnitRaw,
  ingredientName,
  onSelectTarget,
  onApplyMetricPreset,
  onApplyUsPreset,
  anchorRef,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const listId = useId();

  const allOptions = useMemo(
    () => buildSelectableUnits(sourceUnitRaw),
    [sourceUnitRaw]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q)
    );
  }, [allOptions, query]);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointer = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t)) return;
      if (anchorRef.current?.contains(t)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [onClose, anchorRef]);

  return (
    <div
      ref={panelRef}
      id={listId}
      className="absolute left-0 top-full z-50 mt-1 w-[min(100vw-2rem,18rem)] rounded-xl border border-border-subtle bg-white p-2 shadow-lg"
    >
      <label className="sr-only" htmlFor={`${listId}-search`}>
        Search units
      </label>
      <input
        id={`${listId}-search`}
        ref={searchRef}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search units…"
        className="mb-2 w-full rounded-lg border border-border-subtle px-2 py-1.5 text-sm text-ink placeholder:text-ink-muted"
      />

      <div className="mb-2 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => {
            onApplyMetricPreset();
            onClose();
          }}
          className="rounded-md bg-paper px-2 py-1 text-xs font-medium text-ink border border-border-subtle hover:bg-soft-blue/40"
        >
          Metric preset
        </button>
        <button
          type="button"
          onClick={() => {
            onApplyUsPreset();
            onClose();
          }}
          className="rounded-md bg-paper px-2 py-1 text-xs font-medium text-ink border border-border-subtle hover:bg-soft-blue/40"
        >
          US preset
        </button>
      </div>

      {ingredientName && (
        <p className="mb-2 text-xs text-ink-muted leading-snug">
          Cup↔gram uses a rough guess from the ingredient name; treat as approximate.
        </p>
      )}

      <ul
        className="max-h-56 overflow-y-auto text-sm"
        aria-label="Measurement units"
      >
        {filtered.length === 0 ? (
          <li className="px-2 py-2 text-ink-muted">No matching units.</li>
        ) : (
          filtered.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                className="flex w-full rounded-md px-2 py-1.5 text-left text-ink hover:bg-soft-blue/50"
                onClick={() => {
                  onSelectTarget(o.value);
                  onClose();
                }}
              >
                {o.label}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
