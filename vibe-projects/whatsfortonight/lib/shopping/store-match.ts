import { isAlwaysAvailable } from '@/lib/data/always-available';
import { ingredientCoveredByStorageLabels } from '@/lib/storage/recipe-storage-gaps';

/** Whether a recipe ingredient string is covered by pantry-style availability. */
export function ingredientCoveredByNameSet(
  ingredientName: string,
  availableLower: Set<string>
): boolean {
  const n = ingredientName.toLowerCase().trim();
  if (isAlwaysAvailable(n)) return true;
  return ingredientCoveredByStorageLabels(n, availableLower);
}

/** Match recipe ingredient against store product names (lower-cased). */
export function ingredientCoveredByStoreProducts(
  ingredientName: string,
  productNamesLower: Set<string>
): boolean {
  return ingredientCoveredByNameSet(ingredientName, productNamesLower);
}

export function storeAvailabilityRatio(
  ingredientNames: string[],
  productNamesLower: Set<string>
): number {
  if (ingredientNames.length === 0) return 1;
  let hit = 0;
  for (const name of ingredientNames) {
    if (ingredientCoveredByStoreProducts(name, productNamesLower)) hit += 1;
  }
  return hit / ingredientNames.length;
}
