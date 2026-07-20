import { diceTokenOverlap } from '@/lib/ingestion/retailer-ingredient-hybrid';

/**
 * How strongly product title/en_name should move results vs pure embedding distance.
 * Higher = name wins more often over cosine distance alone.
 */
const DEFAULT_NAME_WEIGHT = 1.45;
const DEFAULT_DIST_WEIGHT = 1;

/**
 * Relevance of free-text `query` against a storefront product title (HU + optional EN).
 * Exact / substring / prefix matches dominate; token overlap adds a semantic-ish tiebreak.
 */
export function storefrontNameRelevance(
  query: string,
  productName: string,
  enName?: string | null
): number {
  const q = query.trim().toLowerCase();
  const n = (productName ?? '').trim().toLowerCase();
  const e = (enName ?? '').trim().toLowerCase();
  if (!q) return 0;

  let score = 0;
  if (n === q || e === q) score += 3.2;
  if (n.startsWith(q) || e.startsWith(q)) score += 1.85;
  if (n.includes(q) || e.includes(q)) score += 1.35;

  score += diceTokenOverlap(query, productName || '') * 1.15;
  if (enName?.trim()) {
    score += diceTokenOverlap(query, enName) * 0.55;
  }
  return score;
}

/**
 * Merge pgvector distance (lower = closer) with name relevance (higher = better).
 * Returns a sort key where **larger is better**.
 */
export function semanticNameCombinedScore(
  cosDist: number,
  query: string,
  productName: string,
  enName?: string | null,
  opts?: { nameWeight?: number; distWeight?: number }
): number {
  const wN = opts?.nameWeight ?? DEFAULT_NAME_WEIGHT;
  const wD = opts?.distWeight ?? DEFAULT_DIST_WEIGHT;
  const name = storefrontNameRelevance(query, productName, enName);
  return name * wN - cosDist * wD;
}

export function sortRowsBySemanticThenName<
  T extends { name: string; en_name?: string | null; sem_dist: number },
>(rows: T[], query: string, opts?: { nameWeight?: number; distWeight?: number }): T[] {
  return [...rows].sort(
    (a, b) =>
      semanticNameCombinedScore(b.sem_dist, query, b.name, b.en_name, opts) -
      semanticNameCombinedScore(a.sem_dist, query, a.name, a.en_name, opts)
  );
}
