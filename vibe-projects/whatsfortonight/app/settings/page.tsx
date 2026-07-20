'use client';

import { useEffect, useState } from 'react';
import PageHeader from '@/components/shell/PageHeader';
import AdvancedCalorieSection from '@/components/settings/AdvancedCalorieSection';
import { DISCOVER_DIETARY_OPTIONS } from '@/components/discover/DiscoverContextPanel';
import {
  getDailyKcalTarget,
  setDailyKcalTarget,
  getSelectedStore,
  setSelectedStore,
  getNutritionMode,
  setNutritionMode,
  getAdvancedNutrition,
  setAdvancedNutrition,
  notifyPreferencesChanged,
  getMeasurementPreferenceState,
  setMeasurementPreferenceState,
  clearMeasurementUnitOverrides,
  getPlannerMealSlotPreferences,
  setPlannerMealSlotPreferences,
  type SelectedStorePreference,
  type NutritionMode,
  type AdvancedNutritionPreferences,
  type MeasurementPreset,
  type PlannerMealKind,
} from '@/lib/app-preferences';
import {
  getDiscoveryPreferences,
  setDiscoveryPreferences,
} from '@/lib/discovery-prefs';

const STORES: SelectedStorePreference[] = [
  { chainId: 'cba-hu', label: 'CBA', city: 'Budapest', storeId: null },
  { chainId: 'spar-hu', label: 'Spar', city: 'Budapest', storeId: null },
  { chainId: 'lidl-hu', label: 'Lidl', city: 'Budapest', storeId: null },
  { chainId: 'tesco-hu', label: 'Tesco', city: 'Budapest', storeId: null },
  { chainId: 'aldi-hu', label: 'Aldi', city: 'Budapest', storeId: null },
];

const DEFAULT_ADVANCED: AdvancedNutritionPreferences = {
  sex: 'female',
  ageYears: 32,
  heightCm: 170,
  currentWeightKg: 72,
  goalWeightKg: 68,
  activity: 'moderate',
};

export default function SettingsPage() {
  const [kcal, setKcal] = useState('');
  const [store, setStore] = useState<SelectedStorePreference | null>(null);
  const [saved, setSaved] = useState(false);
  const [mode, setMode] = useState<NutritionMode>('simple');
  const [advanced, setAdvanced] = useState<AdvancedNutritionPreferences>(
    DEFAULT_ADVANCED
  );
  const [measurementPreset, setMeasurementPresetState] =
    useState<MeasurementPreset>('custom');
  const [discoveryDietary, setDiscoveryDietary] = useState(
    () => getDiscoveryPreferences().dietary
  );
  const [plannerMeals, setPlannerMeals] = useState<PlannerMealKind[]>([
    'breakfast',
    'lunch',
    'dinner',
  ]);
  const [plannerDefaultMeal, setPlannerDefaultMeal] =
    useState<PlannerMealKind>('dinner');

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- hydrate form from localStorage on mount */
    const k = getDailyKcalTarget();
    setKcal(k != null ? String(k) : '');
    setStore(getSelectedStore());
    setMode(getNutritionMode());
    setAdvanced(getAdvancedNutrition() ?? DEFAULT_ADVANCED);
    setMeasurementPresetState(getMeasurementPreferenceState().preset);
    setDiscoveryDietary(getDiscoveryPreferences().dietary);
    const plannerPrefs = getPlannerMealSlotPreferences();
    setPlannerMeals(plannerPrefs.enabledMeals);
    setPlannerDefaultMeal(plannerPrefs.defaultMeal);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const save = () => {
    if (store) setSelectedStore(store);

    if (mode === 'simple') {
      setNutritionMode('simple');
      const n = parseInt(kcal, 10);
      if (kcal.trim() === '' || Number.isNaN(n) || n <= 0) {
        setDailyKcalTarget(null);
      } else {
        setDailyKcalTarget(n);
      }
    } else {
      setNutritionMode('advanced');
      setAdvancedNutrition(advanced);
    }

    const m = getMeasurementPreferenceState();
    setMeasurementPreferenceState({
      preset: measurementPreset,
      unitOverrides: m.unitOverrides,
      ingredientUnitOverrides: m.ingredientUnitOverrides,
    });
    setDiscoveryPreferences({ dietary: discoveryDietary });
    setPlannerMealSlotPreferences({
      enabledMeals: plannerMeals,
      defaultMeal: plannerDefaultMeal,
    });

    setSaved(true);
    notifyPreferencesChanged();
    window.setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="max-w-lg mx-auto">
      <PageHeader
        title="Settings"
        description="Soft goals and store defaults — supportive context, not medical advice."
      />

      <div className="space-y-8">
        <section className="rounded-xl border border-border-subtle bg-white p-6">
          <h2 className="font-display text-lg font-semibold text-ink">
            Default store
          </h2>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">
            Budapest MVP — we&apos;ll use this for availability hints on your
            list.
          </p>
          <select
            className="mt-4 w-full rounded-lg border border-border-subtle bg-paper px-3 py-2 text-sm"
            value={store?.chainId ?? STORES[0].chainId}
            onChange={(e) => {
              const s = STORES.find((x) => x.chainId === e.target.value);
              if (s) setStore(s);
            }}
          >
            {STORES.map((s) => (
              <option key={s.chainId} value={s.chainId}>
                {s.label} · {s.city}
              </option>
            ))}
          </select>
        </section>

        <section className="rounded-xl border border-border-subtle bg-white p-6 space-y-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              Calorie guide
            </h2>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Pick a single daily number, or a guided setup based on common
              adult energy equations and a cautious rate of change.
            </p>
          </div>

          <div className="flex rounded-lg border border-border-subtle p-1 bg-paper">
            <button
              type="button"
              onClick={() => setMode('simple')}
              className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
                mode === 'simple'
                  ? 'bg-white text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Simple
            </button>
            <button
              type="button"
              onClick={() => setMode('advanced')}
              className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
                mode === 'advanced'
                  ? 'bg-white text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Advanced
            </button>
          </div>

          {mode === 'simple' ? (
            <div>
              <label htmlFor="kcal" className="text-sm text-ink-muted">
                Daily calories (optional)
              </label>
              <input
                id="kcal"
                type="number"
                min={800}
                max={6000}
                placeholder="e.g. 2000"
                value={kcal}
                onChange={(e) => setKcal(e.target.value)}
                className="mt-2 w-full rounded-lg border border-border-subtle px-3 py-2 text-sm"
              />
              <p className="mt-2 text-xs text-ink-muted">
                Clear the field to turn calorie hints off.
              </p>
            </div>
          ) : (
            <AdvancedCalorieSection value={advanced} onChange={setAdvanced} />
          )}
        </section>

        <section className="rounded-xl border border-border-subtle bg-white p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              Discovery defaults
            </h2>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              These stay visible in Discover and are applied by default until
              you switch them off for a session.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {DISCOVER_DIETARY_OPTIONS.map((option) => {
              const active = Boolean(discoveryDietary[option.key]);
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() =>
                    setDiscoveryDietary((prev) => ({
                      ...prev,
                      [option.key]: !prev[option.key],
                    }))
                  }
                  className={`rounded-full border px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'border-botanical bg-soft-blue/70 text-ink'
                      : 'border-border-subtle bg-paper text-ink-muted hover:bg-soft-blue/40'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-border-subtle bg-white p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              Planner meal slots
            </h2>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Choose which meal slots appear in Planner and what new selections
              default to. Existing plan data is preserved if you hide a slot.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(['breakfast', 'lunch', 'dinner'] as PlannerMealKind[]).map((meal) => {
              const active = plannerMeals.includes(meal);
              const label = meal.charAt(0).toUpperCase() + meal.slice(1);
              return (
                <button
                  key={meal}
                  type="button"
                  onClick={() =>
                    setPlannerMeals((prev) => {
                      if (prev.includes(meal)) {
                        if (prev.length === 1) return prev;
                        const next = prev.filter((m) => m !== meal);
                        if (!next.includes(plannerDefaultMeal)) {
                          setPlannerDefaultMeal(next[0]);
                        }
                        return next;
                      }
                      return [...prev, meal];
                    })
                  }
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'border-botanical bg-soft-blue/70 text-ink'
                      : 'border-border-subtle bg-paper text-ink-muted hover:bg-soft-blue/40'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div>
            <label
              htmlFor="planner-default-meal"
              className="text-sm font-medium text-ink"
            >
              Default selected meal slot
            </label>
            <select
              id="planner-default-meal"
              className="mt-2 w-full rounded-lg border border-border-subtle bg-paper px-3 py-2 text-sm"
              value={plannerDefaultMeal}
              onChange={(e) => setPlannerDefaultMeal(e.target.value as PlannerMealKind)}
            >
              {plannerMeals.map((meal) => (
                <option key={meal} value={meal}>
                  {meal.charAt(0).toUpperCase() + meal.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="rounded-xl border border-border-subtle bg-white p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              Recipe measurements
            </h2>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Tap a quantity badge on a recipe to pick a unit. Defaults here apply
              across recipes; ingredient-specific choices are saved automatically when you
              change a badge. Cup to gram uses a rough density guess from the
              ingredient name.
            </p>
          </div>
          <div>
            <label htmlFor="meas-preset" className="text-sm font-medium text-ink">
              Default style
            </label>
            <select
              id="meas-preset"
              className="mt-2 w-full rounded-lg border border-border-subtle bg-paper px-3 py-2 text-sm"
              value={measurementPreset}
              onChange={(e) =>
                setMeasurementPresetState(e.target.value as MeasurementPreset)
              }
            >
              <option value="custom">Custom (overrides only)</option>
              <option value="metric">Metric (ml, g, …)</option>
              <option value="us_cooking">US-style (cups, oz, …)</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              clearMeasurementUnitOverrides();
            }}
            className="w-full rounded-lg border border-border-subtle bg-paper px-3 py-2 text-sm font-medium text-ink hover:bg-soft-blue/40"
          >
            Clear saved unit overrides
          </button>
        </section>

        <button
          type="button"
          onClick={save}
          className="w-full rounded-lg bg-botanical py-3 text-sm font-semibold text-white hover:bg-botanical-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical"
        >
          Save preferences
        </button>
        {saved ? (
          <p className="text-center text-sm text-botanical" role="status">
            Saved.
          </p>
        ) : null}
      </div>
    </div>
  );
}
