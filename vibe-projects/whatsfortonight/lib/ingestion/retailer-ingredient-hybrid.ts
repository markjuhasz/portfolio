/**
 * Combine embedding cosine with token overlap so HU/EN mismatches are less brittle
 * than cosine alone.
 */

function normalizeForTokens(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9\u00c0-\u024f]+/gi, ' ')
    .trim();
}

/** Sørensen–Dice on word sets (0..1). */
export function diceTokenOverlap(a: string, b: string): number {
  const ta = new Set(
    normalizeForTokens(a)
      .split(/\s+/)
      .filter((w) => w.length > 1)
  );
  const tb = new Set(
    normalizeForTokens(b)
      .split(/\s+/)
      .filter((w) => w.length > 1)
  );
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const x of ta) {
    if (tb.has(x)) inter += 1;
  }
  return (2 * inter) / (ta.size + tb.size);
}

export type HybridMatch = { index: number; sim: number };

/**
 * score = wCos * cosine + wDice * dice(productName, ingredientName)
 */
export function topKIngredientHybrid(opts: {
  queryVec: number[];
  ingVecs: number[][];
  productName: string;
  ingNames: string[];
  cosineFn: (a: number[], b: number[]) => number;
  k: number;
  minCombined: number;
  weightCos?: number;
  weightDice?: number;
}): HybridMatch[] {
  const wCos = opts.weightCos ?? 0.55;
  const wDice = opts.weightDice ?? 0.45;
  const scored = opts.ingNames.map((ingName, index) => {
    const cos = opts.cosineFn(opts.queryVec, opts.ingVecs[index]);
    const dice = diceTokenOverlap(opts.productName, ingName);
    const sim = wCos * cos + wDice * dice;
    return { index, sim };
  });
  scored.sort((x, y) => y.sim - x.sim);
  return scored.filter((x) => x.sim >= opts.minCombined).slice(0, opts.k);
}
