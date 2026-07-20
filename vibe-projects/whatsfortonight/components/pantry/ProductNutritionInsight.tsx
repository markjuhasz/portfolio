'use client';

import type { HealthSummary } from '@/lib/schemas/product.schema';
import KeyNutrientsPer100gTraffic from '@/components/nutrition/KeyNutrientsPer100gTraffic';

export type InsightProductShape = {
  name: string;
  brand?: string | null;
  image_url?: string | null;
  quantity_label?: string | null;
  ecoscore_grade?: string | null;
  nutriscore_grade?: string | null;
  nova_group?: number | null;
  health_summary: HealthSummary;
  per_100g_nutrition: Record<string, number | null>;
  additives_tags?: string[];
  allergens_tags?: string[];
  ingredients_text?: string | null;
};

function partitionMessages(h: HealthSummary): {
  bad: string[];
  moderate: string[];
  good: string[];
} {
  const bad: string[] = [];
  const moderate: string[] = [];
  const good: string[] = [...h.positives];

  const ns = h.nutriscore_grade?.toUpperCase();
  if (ns === 'D' || ns === 'E') {
    bad.push(`Nutri-Score ${ns} — limited nutritional quality`);
  } else if (ns === 'C') {
    moderate.push(`Nutri-Score ${ns} — average`);
  } else if (ns === 'A' || ns === 'B') {
    good.push(`Nutri-Score ${ns}`);
  }

  if (h.nova_group === 4) {
    bad.push('NOVA 4 — ultra-processed');
  } else if (h.nova_group === 3) {
    moderate.push('NOVA 3 — processed');
  } else if (h.nova_group === 2) {
    moderate.push('NOVA 2 — culinary ingredients');
  } else if (h.nova_group === 1) {
    good.push('NOVA 1 — unprocessed or minimally processed');
  }

  if (h.additives_count >= 4) {
    bad.push(`${h.additives_count} additives listed`);
  } else if (h.additives_count > 0) {
    moderate.push(`${h.additives_count} additive${h.additives_count === 1 ? '' : 's'} listed`);
  }

  if (h.allergen_flags.length > 0) {
    moderate.push(`Allergens: ${h.allergen_flags.slice(0, 6).join(', ')}`);
  }

  const warnDedup = new Set<string>();
  for (const w of h.warnings) {
    if (
      ns &&
      w.includes('Nutri-Score') &&
      (w.includes(ns) || w.toLowerCase().includes('nutri-score'))
    ) {
      continue;
    }
    if (w.includes('additive') && h.additives_count > 0) continue;
    if (w.includes('NOVA') && h.nova_group != null) continue;
    if (w.includes('Allergens:') && h.allergen_flags.length > 0) continue;
    if (!warnDedup.has(w)) {
      warnDedup.add(w);
      if (
        w.toLowerCase().includes('consider alternatives') ||
        w.toLowerCase().includes('ultra-processed') ||
        w.toLowerCase().includes('relatively high')
      ) {
        bad.push(w);
      } else {
        moderate.push(w);
      }
    }
  }

  return { bad, moderate, good };
}

export default function ProductNutritionInsight({
  product,
  compact = false,
}: {
  product: InsightProductShape;
  compact?: boolean;
}) {
  const h = product.health_summary;
  const n = product.per_100g_nutrition;
  const pick = (k: string): number | null => {
    const v = n[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const sugars = pick('sugars_100g');
  const sat = pick('saturated-fat_100g');
  let salt = pick('salt_100g');
  if (salt == null) {
    const sod = n['sodium_100g'];
    if (typeof sod === 'number' && Number.isFinite(sod)) {
      salt = (sod * 2.5) / 1000;
    }
  }
  const energyKj = pick('energy-kj_100g');
  const energy = pick('energy-kcal_100g');

  const { bad, moderate, good } = partitionMessages(h);

  return (
    <div className={compact ? 'space-y-3' : 'space-y-5'}>
      <div className="flex gap-3">
        {product.image_url && !compact && (
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={product.image_url}
              alt=""
              className="max-h-full max-w-full object-contain"
            />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-gray-900 leading-snug">{product.name}</p>
          {product.brand && (
            <p className="text-sm text-gray-600 mt-0.5">{product.brand}</p>
          )}
          {product.quantity_label && (
            <p className="text-xs text-gray-500 mt-0.5">{product.quantity_label}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {product.nutriscore_grade && (
          <span className="inline-flex items-center rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold uppercase text-white">
            Nutri {String(product.nutriscore_grade).toUpperCase().slice(0, 1)}
          </span>
        )}
        {product.nova_group != null && (
          <span className="inline-flex rounded-lg bg-violet-100 px-2.5 py-1 text-xs font-medium text-violet-900">
            NOVA {product.nova_group}
          </span>
        )}
        {product.ecoscore_grade && (
          <span className="inline-flex rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-900">
            Eco {String(product.ecoscore_grade).toUpperCase().slice(0, 1)}
          </span>
        )}
      </div>

      <p className="text-sm font-medium text-gray-800">{h.headline}</p>

      {!compact && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">Limit</p>
            <ul className="mt-2 space-y-1.5 text-sm text-rose-950">
              {bad.length === 0 ? (
                <li className="text-rose-700/80">Nothing major flagged</li>
              ) : (
                bad.map((x, i) => (
                  <li key={i} className="leading-snug">
                    {x}
                  </li>
                ))
              )}
            </ul>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Moderate</p>
            <ul className="mt-2 space-y-1.5 text-sm text-amber-950">
              {moderate.length === 0 ? (
                <li className="text-amber-800/80">No moderate notes</li>
              ) : (
                moderate.map((x, i) => (
                  <li key={i} className="leading-snug">
                    {x}
                  </li>
                ))
              )}
            </ul>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900">Good</p>
            <ul className="mt-2 space-y-1.5 text-sm text-emerald-950">
              {good.length === 0 ? (
                <li className="text-emerald-800/80">—</li>
              ) : (
                good.map((x, i) => (
                  <li key={i} className="leading-snug">
                    {x}
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      )}

      {compact && (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800 space-y-1.5">
          {bad.slice(0, 2).map((x, i) => (
            <p key={`b${i}`} className="text-rose-800">
              ↓ {x}
            </p>
          ))}
          {moderate.slice(0, 2).map((x, i) => (
            <p key={`m${i}`} className="text-amber-900">
              ◆ {x}
            </p>
          ))}
          {good.slice(0, 2).map((x, i) => (
            <p key={`g${i}`} className="text-emerald-800">
              ✓ {x}
            </p>
          ))}
        </div>
      )}

      <KeyNutrientsPer100gTraffic
        values={{
          energy_kj: energyKj,
          energy_kcal: energy,
          fat_g: pick('fat_100g'),
          saturated_fat_g: sat,
          carbs_g: pick('carbohydrates_100g'),
          sugars_g: sugars,
          fiber_g: pick('fiber_100g'),
          protein_g: pick('proteins_100g'),
          salt_g: salt,
        }}
      />

      {!compact && product.ingredients_text && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
            Ingredients
          </p>
          <p className="text-sm text-gray-800 leading-relaxed max-h-40 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 p-3">
            {product.ingredients_text}
          </p>
        </div>
      )}
    </div>
  );
}
