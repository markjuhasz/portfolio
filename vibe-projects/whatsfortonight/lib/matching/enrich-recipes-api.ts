import { sql } from '@/lib/db';
import { buildDiscoverAugmentation } from '@/lib/discover/signals';
import type { DiscoverRecipeAugmentation } from '@/lib/discover/types';
import type { RecipeData } from '@/lib/types/recipe';
import { loadUserStorageLines } from '@/lib/storage/load-user-storage';
import { computeRecipeStorageGaps } from '@/lib/storage/recipe-storage-gaps';
import {
  ingredientNamesFromRecipeData,
  storeCoverageRatio,
} from '@/lib/matching/recipe-coverage';

export type RecipeRowWithCoverage = Record<string, unknown> & {
  pantry_coverage?: number;
  low_pantry_availability?: boolean;
  availability_at_store?: number;
  low_store_availability?: boolean;
} & DiscoverRecipeAugmentation;

export async function loadStoreProductNamesLower(
  storeId: string
): Promise<Set<string> | null> {
  const trimmed = storeId.trim();
  if (!/^[0-9a-f-]{36}$/i.test(trimmed)) return null;
  try {
    const prows = await sql`
      SELECT lower(trim(name)) AS n
      FROM public.store_products
      WHERE store_id = ${trimmed}::uuid
    `;
    return new Set(
      (prows as { n: string | null }[])
        .map((r) => r.n)
        .filter((n): n is string => Boolean(n))
    );
  } catch {
    return null;
  }
}

/**
 * Attach pantry_coverage and/or availability_at_store to recipe-shaped rows
 * (must have recipe_data.ingredients when present).
 */
export async function enrichRecipeRowsWithCoverage(
  rows: Record<string, unknown>[],
  options: {
    userId: string | null;
    storeId: string | null;
    mealKcalTarget?: number | null;
  }
): Promise<RecipeRowWithCoverage[]> {
  let storageLines: Awaited<ReturnType<typeof loadUserStorageLines>> | null = null;
  let pantryNameSet: Set<string> | null = null;
  if (options.userId) {
    try {
      storageLines = await loadUserStorageLines(options.userId);
      pantryNameSet = new Set(storageLines.map((line) => line.label.toLowerCase().trim()));
    } catch {
      storageLines = null;
      pantryNameSet = null;
    }
  }

  let storeSet: Set<string> | null = null;
  if (options.storeId?.trim()) {
    storeSet = await loadStoreProductNamesLower(options.storeId);
  }

  return rows.map((recipe) => {
    const rd = recipe.recipe_data as RecipeData | undefined;
    const names = ingredientNamesFromRecipeData(rd);
    const out: RecipeRowWithCoverage = { ...recipe };

    let fullPantryCount: number | null = null;
    let missingPantryNames: string[] | null = null;

    if (storageLines && storageLines.length > 0 && rd?.ingredients?.length) {
      const gapRows = computeRecipeStorageGaps(rd.ingredients, storageLines);
      const coveredRows = gapRows.filter(
        (row) => row.always_available || row.shopping_quantity <= 0
      );
      fullPantryCount = coveredRows.length;
      missingPantryNames = gapRows
        .filter((row) => !row.always_available && row.shopping_quantity > 0)
        .map((row) => row.name);
      const r = gapRows.length > 0 ? coveredRows.length / gapRows.length : 1;
      out.pantry_coverage = r;
      out.low_pantry_availability = r < 0.8;
    }

    if (storeSet && storeSet.size > 0 && names.length > 0) {
      const r = storeCoverageRatio(names, storeSet);
      out.availability_at_store = r;
      out.low_store_availability = r < 0.8;
    }

    Object.assign(
      out,
      buildDiscoverAugmentation({
        recipeData: rd,
        pantryNames: pantryNameSet ? [...pantryNameSet] : null,
        storeNames: storeSet ? [...storeSet] : null,
        mealKcalTarget: options.mealKcalTarget ?? null,
        pantryCoverage: out.pantry_coverage,
        storeCoverage: out.availability_at_store,
      })
    );

    if (fullPantryCount != null && missingPantryNames != null) {
      out.pantry_matched_count = fullPantryCount;
      out.missing_ingredient_count = missingPantryNames.length;
      out.missing_ingredient_sample = missingPantryNames.slice(0, 3);
      out.availability_notes = [
        `Uses ${fullPantryCount} ingredient${fullPantryCount === 1 ? '' : 's'} fully from your storage`,
        ...(out.availability_notes ?? []).filter(
          (note) => !/^Uses \d+ ingredient/.test(note)
        ),
      ];
    }

    return out;
  });
}
