'use client';

import { useMemo } from 'react';
import {
  buildCaloriePlan,
  type ActivityLevel,
  type Sex,
} from '@/lib/nutrition/energy-goals';
import type { AdvancedNutritionPreferences } from '@/lib/app-preferences';

const ACTIVITY_LABELS: { id: ActivityLevel; label: string; hint: string }[] = [
  { id: 'sedentary', label: 'Mostly seated', hint: 'desk job, little walking' },
  { id: 'light', label: 'Light', hint: 'light exercise 1–3 days/week' },
  { id: 'moderate', label: 'Moderate', hint: 'moderate exercise 3–5 days/week' },
  { id: 'active', label: 'Active', hint: 'hard exercise 6–7 days/week' },
  { id: 'very_active', label: 'Very active', hint: 'athletic / physical job + training' },
];

type Props = {
  value: AdvancedNutritionPreferences;
  onChange: (next: AdvancedNutritionPreferences) => void;
};

export default function AdvancedCalorieSection({ value, onChange }: Props) {
  const plan = useMemo(() => {
    try {
      return buildCaloriePlan(value);
    } catch {
      return null;
    }
  }, [value]);

  const canEstimate =
    value.ageYears >= 18 &&
    value.heightCm >= 120 &&
    value.currentWeightKg >= 30 &&
    value.goalWeightKg >= 30;

  const update = <K extends keyof AdvancedNutritionPreferences>(
    key: K,
    v: AdvancedNutritionPreferences[K]
  ) => onChange({ ...value, [key]: v });

  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-muted leading-relaxed">
        Uses the Mifflin–St Jeor equation (common in research and clinics) for
        resting metabolism, then adjusts for typical activity. Timeline assumes
        a{' '}
        <span className="text-ink font-medium">
          moderate, sustainable
        </span>{' '}
        change in energy intake — not crash dieting. For anyone under 18,
        pregnant, or with a medical condition, speak with a clinician before
        changing intake.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block text-sm">
          <span className="text-ink-muted">Sex (for the energy equation)</span>
          <select
            className="mt-1 w-full rounded-lg border border-border-subtle bg-paper px-3 py-2 text-sm"
            value={value.sex}
            onChange={(e) => update('sex', e.target.value as Sex)}
          >
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-ink-muted">Age (years)</span>
          <input
            type="number"
            min={18}
            max={120}
            className="mt-1 w-full rounded-lg border border-border-subtle px-3 py-2 text-sm"
            value={value.ageYears || ''}
            onChange={(e) =>
              update('ageYears', parseInt(e.target.value, 10) || 0)
            }
          />
        </label>
        <label className="block text-sm">
          <span className="text-ink-muted">Height (cm)</span>
          <input
            type="number"
            min={120}
            max={230}
            className="mt-1 w-full rounded-lg border border-border-subtle px-3 py-2 text-sm"
            value={value.heightCm || ''}
            onChange={(e) =>
              update('heightCm', parseFloat(e.target.value) || 0)
            }
          />
        </label>
        <label className="block text-sm">
          <span className="text-ink-muted">Current weight (kg)</span>
          <input
            type="number"
            min={30}
            max={300}
            step={0.1}
            className="mt-1 w-full rounded-lg border border-border-subtle px-3 py-2 text-sm"
            value={value.currentWeightKg || ''}
            onChange={(e) =>
              update('currentWeightKg', parseFloat(e.target.value) || 0)
            }
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-ink-muted">Goal weight (kg)</span>
          <input
            type="number"
            min={30}
            max={300}
            step={0.1}
            className="mt-1 w-full rounded-lg border border-border-subtle px-3 py-2 text-sm"
            value={value.goalWeightKg || ''}
            onChange={(e) =>
              update('goalWeightKg', parseFloat(e.target.value) || 0)
            }
          />
        </label>
      </div>

      <fieldset>
        <legend className="text-sm text-ink-muted mb-2">Usual activity</legend>
        <div className="space-y-2">
          {ACTIVITY_LABELS.map((a) => (
            <label
              key={a.id}
              className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 text-sm transition-colors ${
                value.activity === a.id
                  ? 'border-botanical bg-soft-blue/40'
                  : 'border-border-subtle hover:bg-black/[0.02]'
              }`}
            >
              <input
                type="radio"
                name="activity"
                className="mt-1"
                checked={value.activity === a.id}
                onChange={() => update('activity', a.id)}
              />
              <span>
                <span className="font-medium text-ink">{a.label}</span>
                <span className="block text-xs text-ink-muted">{a.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {canEstimate && plan ? (
        <div
          className="rounded-xl border border-border-subtle bg-paper p-4 space-y-3"
          role="region"
          aria-label="Estimated plan"
        >
          <h3 className="font-display text-sm font-semibold text-ink">
            Estimated plan
          </h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="text-ink-muted">Resting metabolism (approx.)</dt>
              <dd className="font-semibold text-ink">{plan.bmr} kcal/day</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Maintenance (TDEE, approx.)</dt>
              <dd className="font-semibold text-ink">{plan.tdee} kcal/day</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-ink-muted">Suggested daily calories</dt>
              <dd className="font-display text-xl font-bold text-botanical">
                {plan.targetKcal} kcal/day
              </dd>
            </div>
            {plan.intent === 'lose' && plan.timelineLabel ? (
              <div className="sm:col-span-2">
                <dt className="text-ink-muted">
                  Time to goal at a sustainable pace (approx.)
                </dt>
                <dd className="font-semibold text-ink">{plan.timelineLabel}</dd>
                <dd className="text-xs text-ink-muted mt-1">
                  Implied pace about{' '}
                  {(plan.effectiveWeeklyLossKg * 1000).toFixed(0)} g/week from
                  the calorie gap (7700 kcal ≈ 1 kg is a rough rule of thumb).
                  Real life varies.
                </dd>
              </div>
            ) : null}
            {plan.intent === 'gain' && plan.timelineLabel ? (
              <div className="sm:col-span-2">
                <dt className="text-ink-muted">Rough time to goal weight</dt>
                <dd className="font-semibold text-ink">{plan.timelineLabel}</dd>
              </div>
            ) : null}
            {plan.intent === 'maintain' ? (
              <div className="sm:col-span-2 text-sm text-ink-muted">
                Current and goal weight are close — we&apos;ll aim near
                maintenance calories.
              </div>
            ) : null}
          </dl>
          {plan.notes.length > 0 ? (
            <ul className="text-xs text-ink-muted space-y-1 list-disc pl-4">
              {plan.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">
          Enter age (18+), height, and weights to see estimates.
        </p>
      )}
    </div>
  );
}
