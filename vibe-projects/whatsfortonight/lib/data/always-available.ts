/**
 * Always-available essential items that are assumed to be in every kitchen
 * These items are automatically considered when matching recipes
 */
export const ALWAYS_AVAILABLE_ITEMS = [
  'water',
];

/**
 * Check if an ingredient name matches any always-available item
 */
export function isAlwaysAvailable(ingredientName: string): boolean {
  const normalized = ingredientName.toLowerCase().trim();
  if (!normalized) return false;
  // Only treat water as always on-hand. Oils/spices must match explicit pantry lines.
  return /\bwater\b|\bviz\b|víz/u.test(normalized);
}

