'use client';

import { useMemo, useRef, useState } from 'react';
import {
  formatQuantity,
  resolveMeasurementDisplay,
  type MeasurementPreset,
} from '@/lib/measurements';
import { useMeasurementPreferences } from './MeasurementPreferencesContext';
import UnitPickerPopover from './UnitPickerPopover';

/** Kept for call-site compatibility; unit badges are always neutral grey. */
export type StorageCoverageTone = 'neutral' | 'sufficient' | 'short' | 'none';

type Props = {
  quantity: number;
  sourceUnit: string;
  ingredientName?: string;
  className?: string;
  /** @deprecated Coverage is shown on ingredient badges in the ingredients tab only. */
  storageCoverageTone?: StorageCoverageTone;
};

/** Unit / measure control — always grey; use `IngredientCoverageTrigger` for pantry colours. */
const GREY_BUTTON =
  'border-border-subtle bg-black/[0.06] text-ink-muted hover:bg-black/[0.09] hover:text-ink focus:ring-botanical/30';
const GREY_NUM = 'text-ink tabular-nums';

export default function MeasurementBadge({
  quantity,
  sourceUnit,
  ingredientName,
  className = '',
}: Props) {
  const { mergedOverrides, ingredientUnitOverrides, setUnitOverride, setPreset } =
    useMeasurementPreferences();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  const resolved = useMemo(
    () =>
      resolveMeasurementDisplay(
        quantity,
        sourceUnit,
        mergedOverrides,
        ingredientName,
        ingredientUnitOverrides
      ),
    [quantity, sourceUnit, mergedOverrides, ingredientName, ingredientUnitOverrides]
  );

  if (!sourceUnit.trim()) {
    return (
      <span className={`inline tabular-nums font-semibold ${GREY_NUM} ${className}`}>
        {formatQuantity(quantity)}
      </span>
    );
  }

  const applyMetricPreset = () => {
    const p: MeasurementPreset = 'metric';
    setPreset(p);
  };

  const applyUsPreset = () => {
    const p: MeasurementPreset = 'us_cooking';
    setPreset(p);
  };

  return (
    <span className={`relative inline align-baseline ${className}`}>
      <button
        ref={btnRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex max-w-full items-center gap-0.5 rounded-full border px-2 py-0.5 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 ${GREY_BUTTON}`}
      >
        <span>{resolved.label}</span>
      </button>
      {open ? (
        <UnitPickerPopover
          onClose={() => setOpen(false)}
          sourceUnitRaw={sourceUnit}
          ingredientName={ingredientName}
          anchorRef={btnRef}
          onSelectTarget={(target) => {
            setUnitOverride(sourceUnit, target, ingredientName);
          }}
          onApplyMetricPreset={applyMetricPreset}
          onApplyUsPreset={applyUsPreset}
        />
      ) : null}
    </span>
  );
}
