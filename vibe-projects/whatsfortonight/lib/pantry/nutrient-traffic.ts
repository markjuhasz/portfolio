export type NutrientTraffic = 'good' | 'moderate' | 'bad';

/** WHO-ish guidance for solid foods per 100 g (approximate; same idea as label apps). */
export function trafficSugarsGPer100g(g: number | null): NutrientTraffic | null {
  if (g == null || !Number.isFinite(g)) return null;
  if (g <= 5) return 'good';
  if (g <= 15) return 'moderate';
  return 'bad';
}

export function trafficSatFatGPer100g(g: number | null): NutrientTraffic | null {
  if (g == null || !Number.isFinite(g)) return null;
  if (g <= 1.5) return 'good';
  if (g <= 5) return 'moderate';
  return 'bad';
}

/** Salt in g/100g (Open Food Facts `salt_100g`). */
export function trafficSaltGPer100g(g: number | null): NutrientTraffic | null {
  if (g == null || !Number.isFinite(g)) return null;
  if (g <= 0.3) return 'good';
  if (g <= 1.5) return 'moderate';
  return 'bad';
}

/** Total fat per 100 g — UK-style “low / med / high” bands (typical front-of-pack). */
export function trafficTotalFatGPer100g(g: number | null): NutrientTraffic | null {
  if (g == null || !Number.isFinite(g)) return null;
  if (g <= 3) return 'good';
  if (g <= 17.5) return 'moderate';
  return 'bad';
}

/** Dietary fiber per 100 g — higher is better (inverse of salt/sugar framing). */
export function trafficFiberGPer100g(g: number | null): NutrientTraffic | null {
  if (g == null || !Number.isFinite(g)) return null;
  if (g >= 5) return 'good';
  if (g >= 1.5) return 'moderate';
  return 'bad';
}

export function trafficLabel(t: NutrientTraffic | null): string {
  if (t === 'good') return 'Favorable';
  if (t === 'moderate') return 'Moderate';
  if (t === 'bad') return 'High';
  return '';
}

/** Tooltip / aria text: `fiber` uses “high/low fiber” wording instead of “high” for a good outcome. */
export function trafficNutrientDotTitle(
  t: NutrientTraffic | null,
  profile: 'limit' | 'fiber'
): string {
  if (!t) return '';
  if (profile === 'fiber') {
    if (t === 'good') return 'High fiber';
    if (t === 'moderate') return 'Moderate fiber';
    return 'Low fiber';
  }
  return trafficLabel(t);
}
