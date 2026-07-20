'use client';

import {
  trafficFiberGPer100g,
  trafficLabel,
  trafficNutrientDotTitle,
  trafficSaltGPer100g,
  trafficSatFatGPer100g,
  trafficSugarsGPer100g,
  trafficTotalFatGPer100g,
  type NutrientTraffic,
} from '@/lib/pantry/nutrient-traffic';

/** All per-100 g/ml fields we may show (store catalog + OFF-derived rows). */
export type Per100gNutrientNumbers = {
  energy_kj: number | null;
  energy_kcal: number | null;
  fat_g: number | null;
  saturated_fat_g: number | null;
  carbs_g: number | null;
  sugars_g: number | null;
  fiber_g: number | null;
  protein_g: number | null;
  salt_g: number | null;
};

function trafficDot(t: NutrientTraffic | null) {
  if (!t) return 'bg-gray-200';
  if (t === 'good') return 'bg-emerald-500';
  if (t === 'moderate') return 'bg-amber-400';
  return 'bg-rose-500';
}

function NutrientRow({
  label,
  value,
  unit,
  traffic,
  trafficProfile = 'limit',
}: {
  label: string;
  value: string;
  unit: string;
  traffic: NutrientTraffic | null;
  /** `fiber`: green = high fiber (good); `limit`: green = favorable low sugar/salt/fat. */
  trafficProfile?: 'limit' | 'fiber';
}) {
  const title =
    traffic && trafficProfile === 'fiber'
      ? trafficNutrientDotTitle(traffic, 'fiber')
      : traffic
        ? trafficNutrientDotTitle(traffic, 'limit')
        : '';
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 text-sm border-b border-gray-100 last:border-0">
      <span className="text-gray-700">{label}</span>
      <span className="flex items-center gap-2 shrink-0">
        {traffic && (
          <span
            className={`inline-block h-2 w-2 rounded-full ${trafficDot(traffic)}`}
            title={title}
            aria-label={title}
          />
        )}
        <span className="font-medium tabular-nums text-gray-900">
          {value}
          {unit ? <span className="text-gray-500 font-normal ml-0.5">{unit}</span> : null}
        </span>
      </span>
    </div>
  );
}

function formatNum(n: number | null, decimals = 1): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n >= 10 ? n.toFixed(0) : n.toFixed(decimals);
}

function partitionNutrientTrafficMessages(v: Per100gNutrientNumbers): {
  limit: string[];
  moderate: string[];
  good: string[];
} {
  const limit: string[] = [];
  const moderate: string[] = [];
  const good: string[] = [];

  const limitNutrients: [string, NutrientTraffic | null][] = [
    ['Total fat', trafficTotalFatGPer100g(v.fat_g)],
    ['Saturated fat', trafficSatFatGPer100g(v.saturated_fat_g)],
    ['Sugars', trafficSugarsGPer100g(v.sugars_g)],
    ['Salt', trafficSaltGPer100g(v.salt_g)],
  ];

  for (const [label, t] of limitNutrients) {
    if (t === 'bad') {
      limit.push(`${label} — limit (${trafficLabel(t).toLowerCase()} per 100 g)`);
    } else if (t === 'moderate') {
      moderate.push(`${label} — ${trafficLabel(t).toLowerCase()} per 100 g`);
    } else if (t === 'good') {
      good.push(`${label} — ${trafficLabel(t).toLowerCase()} per 100 g`);
    }
  }

  const fiberT = trafficFiberGPer100g(v.fiber_g);
  if (fiberT === 'bad') {
    limit.push('Fiber — low per 100 g');
  } else if (fiberT === 'moderate') {
    moderate.push('Fiber — moderate per 100 g');
  } else if (fiberT === 'good') {
    good.push('Fiber — high per 100 g');
  }

  return { limit, moderate, good };
}

export function hasAnyPer100gNutrient(v: Per100gNutrientNumbers): boolean {
  return (
    Object.values(v) as (number | null)[]
  ).some((x) => x != null && Number.isFinite(x));
}

/** @deprecated use hasAnyPer100gNutrient */
export const hasAnyPer100gKeyNutrient = hasAnyPer100gNutrient;

export default function KeyNutrientsPer100gTraffic({
  values,
  nutrientTrafficSummary = false,
  className = '',
}: {
  values: Per100gNutrientNumbers;
  /** When true, show Limit / Moderate / Good bullets from traffic-backed nutrients. */
  nutrientTrafficSummary?: boolean;
  className?: string;
}) {
  if (!hasAnyPer100gNutrient(values)) return null;

  const fatT = trafficTotalFatGPer100g(values.fat_g);
  const satT = trafficSatFatGPer100g(values.saturated_fat_g);
  const sugarT = trafficSugarsGPer100g(values.sugars_g);
  const saltT = trafficSaltGPer100g(values.salt_g);
  const fiberT = trafficFiberGPer100g(values.fiber_g);

  const { limit, moderate, good } = partitionNutrientTrafficMessages(values);
  const showSummaryBox =
    nutrientTrafficSummary && limit.length + moderate.length + good.length > 0;

  type RowSpec = {
    key: string;
    label: string;
    value: number | null;
    unit: string;
    decimals?: number;
    traffic: NutrientTraffic | null;
    trafficProfile?: 'limit' | 'fiber';
  };

  const rowDefs: RowSpec[] = [
    {
      key: 'kj',
      label: 'Energy (kJ)',
      value: values.energy_kj,
      unit: '',
      decimals: 0,
      traffic: null,
    },
    {
      key: 'kcal',
      label: 'Energy (kcal)',
      value: values.energy_kcal,
      unit: '',
      decimals: 0,
      traffic: null,
    },
    {
      key: 'fat',
      label: 'Fat',
      value: values.fat_g,
      unit: 'g',
      traffic: fatT,
    },
    {
      key: 'sat',
      label: 'Saturated fat',
      value: values.saturated_fat_g,
      unit: 'g',
      traffic: satT,
    },
    {
      key: 'carbs',
      label: 'Carbohydrate',
      value: values.carbs_g,
      unit: 'g',
      traffic: null,
    },
    {
      key: 'sugars',
      label: 'Sugars',
      value: values.sugars_g,
      unit: 'g',
      traffic: sugarT,
    },
    {
      key: 'fiber',
      label: 'Fiber',
      value: values.fiber_g,
      unit: 'g',
      traffic: fiberT,
      trafficProfile: 'fiber',
    },
    {
      key: 'protein',
      label: 'Protein',
      value: values.protein_g,
      unit: 'g',
      traffic: null,
    },
    {
      key: 'salt',
      label: 'Salt',
      value: values.salt_g,
      unit: 'g',
      traffic: saltT,
    },
  ];

  const rows = rowDefs.filter((r) => r.value != null && Number.isFinite(r.value));

  return (
    <div className={className}>
      {showSummaryBox ? (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800 space-y-1.5 mb-2">
          {limit.map((x, i) => (
            <p key={`l${i}`} className="text-rose-800">
              ↓ {x}
            </p>
          ))}
          {moderate.map((x, i) => (
            <p key={`m${i}`} className="text-amber-900">
              ◆ {x}
            </p>
          ))}
          {good.map((x, i) => (
            <p key={`g${i}`} className="text-emerald-800">
              ✓ {x}
            </p>
          ))}
        </div>
      ) : null}

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
          Key nutrients (per 100 g)
        </p>
        <div className="rounded-xl border border-gray-200 bg-white px-3">
          {rows.map((r) => (
            <NutrientRow
              key={r.key}
              label={r.label}
              value={formatNum(r.value, r.decimals ?? 1)}
              unit={r.unit}
              traffic={r.traffic}
              trafficProfile={r.trafficProfile ?? 'limit'}
            />
          ))}
        </div>
        <p className="mt-1 text-[11px] text-gray-500">
          Dots for fat, saturates, sugars, salt, and fiber (green = favorable for that nutrient; red =
          limit intake or low fiber). Carbohydrate and protein have no band on this view. Not medical
          advice.
        </p>
      </div>
    </div>
  );
}
