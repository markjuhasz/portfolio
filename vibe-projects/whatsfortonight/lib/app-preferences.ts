import {
  buildCaloriePlan,
  type ActivityLevel,
  type Sex,
} from '@/lib/nutrition/energy-goals';
import {
  buildMergedOverrides,
  ingredientUnitOverrideKey,
  normalizeOverrideMap,
  type MeasurementPreferenceState,
  type MeasurementPreset,
} from '@/lib/measurements/resolve-display';

const STORE_KEY = 'wft:selectedStore';
const KCAL_KEY = 'wft:dailyKcalTarget';
const NUTRITION_MODE_KEY = 'wft:nutritionMode';
const ADVANCED_KEY = 'wft:advancedNutrition';
const MEASUREMENT_PREFS_KEY = 'wft:measurementPrefsV1';
const PLANNER_MEAL_SLOTS_KEY = 'wft:plannerMealSlotsV1';

export type { MeasurementPreferenceState, MeasurementPreset } from '@/lib/measurements/resolve-display';

const DEFAULT_MEASUREMENT: MeasurementPreferenceState = {
  preset: 'custom',
  unitOverrides: {},
  ingredientUnitOverrides: {},
};

export type SelectedStorePreference = {
  chainId: string;
  label: string;
  city: string;
  /** Selected chain store (Neon `stores.id`) for Budapest MVP. */
  storeId: string | null;
};

export type NutritionMode = 'simple' | 'advanced';

export type AdvancedNutritionPreferences = {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  currentWeightKg: number;
  goalWeightKg: number;
  activity: ActivityLevel;
};

export type PlannerMealKind = 'breakfast' | 'lunch' | 'dinner';

export type PlannerMealSlotPreferences = {
  enabledMeals: PlannerMealKind[];
  defaultMeal: PlannerMealKind;
};

export const DEFAULT_PLANNER_MEAL_SLOT_PREFERENCES: PlannerMealSlotPreferences = {
  enabledMeals: ['breakfast', 'lunch', 'dinner'],
  defaultMeal: 'dinner',
};

/** SSR-safe default; use for initial React state so first client paint matches the server. */
export const DEFAULT_SELECTED_STORE: SelectedStorePreference = {
  chainId: 'lidl-hu',
  label: 'Lidl',
  city: 'Budapest',
  storeId: null,
};

export function getSelectedStore(): SelectedStorePreference {
  if (typeof window === 'undefined') return DEFAULT_SELECTED_STORE;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return DEFAULT_SELECTED_STORE;
    const parsed = JSON.parse(raw) as Partial<SelectedStorePreference>;
    if (parsed?.label && parsed?.city) {
      return {
        chainId: parsed.chainId ?? DEFAULT_SELECTED_STORE.chainId,
        label: parsed.label,
        city: parsed.city,
        storeId: parsed.storeId ?? null,
      };
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_SELECTED_STORE;
}

export function setSelectedStore(pref: SelectedStorePreference): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORE_KEY, JSON.stringify(pref));
}

export function getNutritionMode(): NutritionMode {
  if (typeof window === 'undefined') return 'simple';
  const raw = localStorage.getItem(NUTRITION_MODE_KEY);
  return raw === 'advanced' ? 'advanced' : 'simple';
}

export function setNutritionMode(mode: NutritionMode): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(NUTRITION_MODE_KEY, mode);
}

export function getAdvancedNutrition(): AdvancedNutritionPreferences | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ADVANCED_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<AdvancedNutritionPreferences>;
    if (
      p &&
      (p.sex === 'female' || p.sex === 'male') &&
      typeof p.ageYears === 'number' &&
      typeof p.heightCm === 'number' &&
      typeof p.currentWeightKg === 'number' &&
      typeof p.goalWeightKg === 'number' &&
      p.activity &&
      typeof p.activity === 'string'
    ) {
      return {
        sex: p.sex,
        ageYears: p.ageYears,
        heightCm: p.heightCm,
        currentWeightKg: p.currentWeightKg,
        goalWeightKg: p.goalWeightKg,
        activity: p.activity as ActivityLevel,
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function setAdvancedNutrition(
  prefs: AdvancedNutritionPreferences | null
): void {
  if (typeof window === 'undefined') return;
  if (!prefs) {
    localStorage.removeItem(ADVANCED_KEY);
    return;
  }
  localStorage.setItem(ADVANCED_KEY, JSON.stringify(prefs));
}

function isAdvancedComplete(a: AdvancedNutritionPreferences): boolean {
  return (
    a.ageYears >= 18 &&
    a.ageYears <= 120 &&
    a.heightCm >= 120 &&
    a.heightCm <= 230 &&
    a.currentWeightKg >= 30 &&
    a.currentWeightKg <= 300 &&
    a.goalWeightKg >= 30 &&
    a.goalWeightKg <= 300
  );
}

export function getDailyKcalTarget(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KCAL_KEY);
    if (raw == null || raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  } catch {
    return null;
  }
}

/**
 * Single number to use in UI hints: advanced plan target when mode is advanced and valid, else simple kcal.
 */
export function getEffectiveDailyCalorieTarget(): number | null {
  if (typeof window === 'undefined') return null;
  if (getNutritionMode() === 'advanced') {
    const adv = getAdvancedNutrition();
    if (!adv || !isAdvancedComplete(adv)) return null;
    try {
      const plan = buildCaloriePlan(adv);
      return plan.targetKcal;
    } catch {
      return null;
    }
  }
  return getDailyKcalTarget();
}

export function setDailyKcalTarget(kcal: number | null): void {
  if (typeof window === 'undefined') return;
  if (kcal == null || kcal <= 0) {
    localStorage.removeItem(KCAL_KEY);
    return;
  }
  localStorage.setItem(KCAL_KEY, String(Math.round(kcal)));
}

export function notifyPreferencesChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('wft-preferences-changed'));
}

export function getPlannerMealSlotPreferences(): PlannerMealSlotPreferences {
  if (typeof window === 'undefined') return DEFAULT_PLANNER_MEAL_SLOT_PREFERENCES;
  try {
    const raw = localStorage.getItem(PLANNER_MEAL_SLOTS_KEY);
    if (!raw) return DEFAULT_PLANNER_MEAL_SLOT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<PlannerMealSlotPreferences>;
    const enabledRaw = Array.isArray(parsed.enabledMeals) ? parsed.enabledMeals : [];
    const enabledMeals = enabledRaw.filter(
      (m): m is PlannerMealKind => m === 'breakfast' || m === 'lunch' || m === 'dinner'
    );
    const safeEnabled = enabledMeals.length
      ? Array.from(new Set(enabledMeals))
      : DEFAULT_PLANNER_MEAL_SLOT_PREFERENCES.enabledMeals;
    const defaultMeal =
      parsed.defaultMeal === 'breakfast' ||
      parsed.defaultMeal === 'lunch' ||
      parsed.defaultMeal === 'dinner'
        ? parsed.defaultMeal
        : DEFAULT_PLANNER_MEAL_SLOT_PREFERENCES.defaultMeal;
    return {
      enabledMeals: safeEnabled,
      defaultMeal: safeEnabled.includes(defaultMeal) ? defaultMeal : safeEnabled[0],
    };
  } catch {
    return DEFAULT_PLANNER_MEAL_SLOT_PREFERENCES;
  }
}

export function setPlannerMealSlotPreferences(
  prefs: PlannerMealSlotPreferences
): void {
  if (typeof window === 'undefined') return;
  const enabledMeals = prefs.enabledMeals.filter(
    (m): m is PlannerMealKind => m === 'breakfast' || m === 'lunch' || m === 'dinner'
  );
  const safeEnabled = enabledMeals.length
    ? Array.from(new Set(enabledMeals))
    : DEFAULT_PLANNER_MEAL_SLOT_PREFERENCES.enabledMeals;
  const safeDefault = safeEnabled.includes(prefs.defaultMeal)
    ? prefs.defaultMeal
    : safeEnabled[0];
  localStorage.setItem(
    PLANNER_MEAL_SLOTS_KEY,
    JSON.stringify({ enabledMeals: safeEnabled, defaultMeal: safeDefault })
  );
}

export function subscribePreferencesChanged(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener('wft-preferences-changed', handler);
  return () => window.removeEventListener('wft-preferences-changed', handler);
}

export function getMeasurementPreferenceState(): MeasurementPreferenceState {
  if (typeof window === 'undefined') return DEFAULT_MEASUREMENT;
  try {
    const raw = localStorage.getItem(MEASUREMENT_PREFS_KEY);
    if (!raw) return DEFAULT_MEASUREMENT;
    const p = JSON.parse(raw) as Partial<MeasurementPreferenceState>;
    const preset: MeasurementPreset =
      p.preset === 'metric' || p.preset === 'us_cooking' || p.preset === 'custom'
        ? p.preset
        : 'custom';
    const unitOverrides =
      p.unitOverrides && typeof p.unitOverrides === 'object'
        ? normalizeOverrideMap(p.unitOverrides as Record<string, string>)
        : {};
    const rawIngredientOverrides =
      p.ingredientUnitOverrides && typeof p.ingredientUnitOverrides === 'object'
        ? (p.ingredientUnitOverrides as Record<string, string>)
        : {};
    const ingredientUnitOverrides: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawIngredientOverrides)) {
      const trimmedKey = key.trim();
      if (!trimmedKey.includes('::')) continue;
      const normalizedValue = normalizeOverrideMap({ x: value }).x;
      if (!normalizedValue) continue;
      ingredientUnitOverrides[trimmedKey] = normalizedValue;
    }
    return { preset, unitOverrides, ingredientUnitOverrides };
  } catch {
    return DEFAULT_MEASUREMENT;
  }
}

export function setMeasurementPreferenceState(
  state: MeasurementPreferenceState
): void {
  if (typeof window === 'undefined') return;
  const normalized: MeasurementPreferenceState = {
    preset: state.preset,
    unitOverrides: normalizeOverrideMap(state.unitOverrides),
    ingredientUnitOverrides: state.ingredientUnitOverrides ?? {},
  };
  localStorage.setItem(MEASUREMENT_PREFS_KEY, JSON.stringify(normalized));
  notifyPreferencesChanged();
}

export function setMeasurementPreset(preset: MeasurementPreset): void {
  const cur = getMeasurementPreferenceState();
  setMeasurementPreferenceState({ ...cur, preset });
}

export function setMeasurementUnitOverride(
  sourceUnit: string,
  targetUnit: string
): void {
  const cur = getMeasurementPreferenceState();
  const patch = normalizeOverrideMap({ [sourceUnit]: targetUnit });
  setMeasurementPreferenceState({
    ...cur,
    unitOverrides: { ...cur.unitOverrides, ...patch },
  });
}

export function setMeasurementIngredientUnitOverride(
  ingredientName: string,
  sourceUnit: string,
  targetUnit: string
): void {
  const cur = getMeasurementPreferenceState();
  const patch = normalizeOverrideMap({ x: targetUnit }).x;
  const key = ingredientUnitOverrideKey(ingredientName, sourceUnit);
  if (!patch || !key) return;
  setMeasurementPreferenceState({
    ...cur,
    ingredientUnitOverrides: {
      ...cur.ingredientUnitOverrides,
      [key]: patch,
    },
  });
}

export function clearMeasurementUnitOverrides(): void {
  const cur = getMeasurementPreferenceState();
  setMeasurementPreferenceState({
    ...cur,
    unitOverrides: {},
    ingredientUnitOverrides: {},
  });
}

/** Preset defaults merged with user per-unit overrides (client-only). */
export function getMergedMeasurementOverrides(): Record<string, string> {
  return buildMergedOverrides(getMeasurementPreferenceState());
}
