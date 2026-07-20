'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  getEffectiveDailyCalorieTarget,
  subscribePreferencesChanged,
} from '@/lib/app-preferences';

type GoalSummaryInlineProps = {
  /** Approximate kcal for the suggested meal, if known */
  mealKcalApprox?: number | null;
};

export default function GoalSummaryInline({ mealKcalApprox }: GoalSummaryInlineProps) {
  const [daily, setDaily] = useState<number | null>(null);

  useEffect(() => {
    const refresh = () => setDaily(getEffectiveDailyCalorieTarget());
    refresh();
    return subscribePreferencesChanged(refresh);
  }, []);

  if (!daily && mealKcalApprox == null) {
    return (
      <p className="text-sm text-ink-muted">
        <Link href="/settings" className="text-botanical font-medium hover:underline">
          Add a soft daily calorie target
        </Link>{' '}
        to see gentle &quot;fits your day&quot; hints.
      </p>
    );
  }

  if (daily && mealKcalApprox != null) {
    const remaining = Math.max(0, daily - mealKcalApprox);
    return (
      <p className="text-sm text-ink-muted">
        Roughly{' '}
        <span className="font-semibold text-ink">{mealKcalApprox} kcal</span> for
        this plate — about{' '}
        <span className="font-semibold text-ink">{remaining} kcal</span> left if
        you&apos;re aiming near {daily} kcal today.
      </p>
    );
  }

  return (
    <p className="text-sm text-ink-muted">
      Daily guide: about <span className="font-semibold text-ink">{daily} kcal</span>
      .{' '}
      <Link href="/settings" className="text-botanical hover:underline">
        Adjust
      </Link>
    </p>
  );
}
