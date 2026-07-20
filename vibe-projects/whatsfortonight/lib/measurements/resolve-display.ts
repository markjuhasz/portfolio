import { convertMeasurement, formatQuantity } from './convert';
import { canonicalUnitKey } from './normalize';

export type MeasurementPreset = 'metric' | 'us_cooking' | 'custom';

export type MeasurementPreferenceState = {
  preset: MeasurementPreset;
  /** Canonical source unit key → target unit (canonical or common alias). */
  unitOverrides: Record<string, string>;
  /** Canonical "<ingredient-name>::<source-unit>" → target unit. */
  ingredientUnitOverrides: Record<string, string>;
};

/** Defaults applied when preset is metric (user overrides win). */
export const PRESET_METRIC_OVERRIDES: Record<string, string> = {
  cup: 'ml',
  tbsp: 'ml',
  tsp: 'ml',
  fl_oz: 'ml',
  pt: 'ml',
  qt: 'ml',
  gal: 'ml',
  oz: 'g',
  lb: 'g',
};

/** Defaults applied when preset is US-oriented (user overrides win). */
export const PRESET_US_COOKING_OVERRIDES: Record<string, string> = {
  g: 'oz',
  kg: 'lb',
  ml: 'fl_oz',
  l: 'qt',
  cl: 'fl_oz',
  dl: 'cup',
};

export function buildMergedOverrides(
  state: MeasurementPreferenceState
): Record<string, string> {
  const base =
    state.preset === 'metric'
      ? { ...PRESET_METRIC_OVERRIDES }
      : state.preset === 'us_cooking'
        ? { ...PRESET_US_COOKING_OVERRIDES }
        : {};
  return { ...base, ...state.unitOverrides };
}

export function effectiveTargetForSource(
  sourceUnitRaw: string,
  merged: Record<string, string>
): string | null {
  const ck = canonicalUnitKey(sourceUnitRaw);
  if (!ck) return null;
  const t = merged[ck];
  if (!t) return null;
  const tk = canonicalUnitKey(t);
  if (tk && tk === ck) return null;
  return t;
}

export function normalizeIngredientNameKey(ingredientNameRaw: string): string {
  return ingredientNameRaw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function ingredientUnitOverrideKey(
  ingredientNameRaw: string,
  sourceUnitRaw: string
): string | null {
  const ingredientKey = normalizeIngredientNameKey(ingredientNameRaw);
  const sourceKey = canonicalUnitKey(sourceUnitRaw);
  if (!ingredientKey || !sourceKey) return null;
  return `${ingredientKey}::${sourceKey}`;
}

export type ResolvedDisplay = {
  quantity: number;
  unitLabel: string;
  approximate?: boolean;
  /** Full line for badge label */
  label: string;
};

export function resolveMeasurementDisplay(
  quantity: number,
  sourceUnitRaw: string,
  merged: Record<string, string>,
  ingredientName?: string,
  ingredientUnitOverrides?: Record<string, string>
): ResolvedDisplay {
  const unitTrim = sourceUnitRaw?.trim() ?? '';
  const baseLabel = unitTrim
    ? `${formatQuantity(quantity)} ${unitTrim}`
    : formatQuantity(quantity);

  const ingredientOverride =
    ingredientName && ingredientUnitOverrides
      ? ingredientUnitOverrideKey(ingredientName, unitTrim)
      : null;
  const targetFromIngredient =
    ingredientOverride && ingredientUnitOverrides
      ? ingredientUnitOverrides[ingredientOverride] ?? null
      : null;
  const target = targetFromIngredient ?? effectiveTargetForSource(unitTrim, merged);
  if (!target) {
    return {
      quantity,
      unitLabel: unitTrim,
      label: baseLabel,
    };
  }

  const conv = convertMeasurement(quantity, unitTrim, target, {
    ingredientName,
  });
  if (!conv) {
    return {
      quantity,
      unitLabel: unitTrim,
      label: baseLabel,
    };
  }

  return {
    quantity: conv.quantity,
    unitLabel: conv.unit,
    approximate: conv.approximate,
    label: `${formatQuantity(conv.quantity)} ${conv.unit}`,
  };
}

/** Normalize override map keys/values to canonical keys for storage. */
export function normalizeOverrideMap(
  raw: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const ck = canonicalUnitKey(k);
    const tk = canonicalUnitKey(v);
    if (!ck || !tk) continue;
    out[ck] = tk;
  }
  return out;
}
