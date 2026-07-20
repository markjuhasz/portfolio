import { isAlwaysAvailable } from '@/lib/data/always-available';
import {
  amountFromAxisToRecipeUnit,
  amountOnComparisonAxis,
  pickComparisonAxis,
} from '@/lib/measurements/storage-compare';
import { huPantryCoversRecipeIngredient } from '@/lib/shopping/ingredient-hu-retail';
import type { Ingredient } from '@/lib/types/recipe';

export type StorageLine = {
  label: string;
  quantity: number;
  unit: string;
  source: 'pantry' | 'shelf';
};

/** Rows that still need buying (used by Tonight panel, recipe shopping panel). */
export function rowsMissingForShopping(rows: RecipeStorageRow[]): RecipeStorageRow[] {
  return rows.filter(
    (r) =>
      !r.always_available &&
      r.shopping_quantity > 0 &&
      r.name.trim().length > 0
  );
}

export type RecipeStorageRow = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  always_available: boolean;
  matched: boolean;
  storage_lines: StorageLine[];
  /** Total on hand expressed in the recipe line's unit when conversion is reliable; otherwise null. */
  have_in_recipe_unit: number | null;
  /** How much still to buy in `shopping_unit`; 0 means nothing to buy. */
  shopping_quantity: number;
  shopping_unit: string;
  /** When we cannot compare units, we still suggest buying the full recipe amount. */
  quantity_compare_unreliable: boolean;
  note: string | null;
};

type UnitFamily = 'mass' | 'volume' | 'count' | 'unknown';

function normUnit(u: string): string {
  return u.trim().toLowerCase();
}

function normalizeIngredientName(x: string): string {
  return x
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularizeWord(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function singularizePhrase(x: string): string {
  return x
    .split(' ')
    .map((w) => singularizeWord(w))
    .join(' ');
}

const INGREDIENT_CANONICAL_GROUPS: string[][] = [
  [
    'flour',
    'all purpose flour',
    'allpurpose flour',
    'plain flour',
    'white flour',
    'wheat flour',
    'finomliszt',
    'buzaliszt',
  ],
  ['salt', 'sea salt', 'table salt', 'kosher salt', 'so'],
  ['black pepper', 'pepper', 'ground black pepper', 'freshly ground black pepper', 'bors'],
];

function canonicalIngredientKey(normalizedName: string): string {
  const singular = singularizePhrase(normalizedName);
  for (const group of INGREDIENT_CANONICAL_GROUPS) {
    if (group.includes(singular)) return group[0];
  }
  return singular;
}

function ingredientComponents(normalizedName: string): string[] {
  if (/\bsalt\s+and\s+(black\s+)?pepper\b/.test(normalizedName)) {
    return ['salt', 'black pepper'];
  }
  return [canonicalIngredientKey(normalizedName)];
}

export function storageCoversRecipeName(recipeName: string, storageDisplayName: string): boolean {
  const rn = normalizeIngredientName(recipeName);
  const sn = normalizeIngredientName(storageDisplayName);
  if (!rn || !sn) return false;
  if (rn === sn) return true;
  if (singularizePhrase(rn) === singularizePhrase(sn)) return true;

  const recipeParts = ingredientComponents(rn);
  const storageKey = canonicalIngredientKey(sn);
  if (recipeParts.includes(storageKey)) return true;

  return huPantryCoversRecipeIngredient(rn, sn);
}

function allRecipeComponentsCovered(recipeName: string, storage: StorageLine[]): boolean {
  const rn = normalizeIngredientName(recipeName);
  const components = ingredientComponents(rn);
  if (components.length <= 1) return false;

  return components.every((component) =>
    storage.some((line) => storageCoversRecipeName(component, line.label))
  );
}

export function ingredientCoveredByStorageLabels(
  recipeName: string,
  storageLabels: Iterable<string>
): boolean {
  if (isAlwaysAvailable(recipeName)) return true;
  const rn = normalizeIngredientName(recipeName);
  const components = ingredientComponents(rn);
  const labels = [...storageLabels];

  if (components.length > 1) {
    return components.every((component) =>
      labels.some((label) => storageCoversRecipeName(component, label))
    );
  }

  return labels.some((label) => storageCoversRecipeName(recipeName, label));
}

function unitFamily(unit: string): UnitFamily {
  const u = normUnit(unit);
  if (
    !u ||
    u === '-' ||
    u === 'pc' ||
    u === 'pcs' ||
    u === 'piece' ||
    u === 'pieces' ||
    u === 'whole' ||
    u === 'db' ||
    u === 'x' ||
    u === 'ea' ||
    u === 'each' ||
    u === 'clove' ||
    u === 'cloves' ||
    u === 'large' ||
    u === 'medium' ||
    u === 'small'
  ) {
    return 'count';
  }
  if (
    u === 'g' ||
    u === 'gram' ||
    u === 'grams' ||
    u === 'kg' ||
    u === 'kilogram' ||
    u === 'kilograms' ||
    u === 'oz' ||
    u === 'lb' ||
    u === 'lbs'
  ) {
    return 'mass';
  }
  if (
    u === 'ml' ||
    u === 'milliliter' ||
    u === 'milliliters' ||
    u === 'l' ||
    u === 'liter' ||
    u === 'litre' ||
    u === 'liters' ||
    u === 'litres' ||
    u === 'dl' ||
    u === 'cl'
  ) {
    return 'volume';
  }
  return 'unknown';
}

/** Convert to canonical base within family (g, ml, or count). */
function toBase(
  qty: number,
  unit: string
): { family: UnitFamily; base: number } | null {
  if (!Number.isFinite(qty) || qty < 0) return null;
  const u = normUnit(unit);
  const fam = unitFamily(unit);
  if (fam === 'unknown') return null;
  if (fam === 'count') {
    return { family: 'count', base: qty };
  }
  if (fam === 'mass') {
    if (u === 'kg' || u === 'kilogram' || u === 'kilograms')
      return { family: 'mass', base: qty * 1000 };
    if (u === 'g' || u === 'gram' || u === 'grams')
      return { family: 'mass', base: qty };
    if (u === 'oz') return { family: 'mass', base: qty * 28.3495 };
    if (u === 'lb' || u === 'lbs') return { family: 'mass', base: qty * 453.592 };
    return null;
  }
  if (fam === 'volume') {
    if (u === 'l' || u === 'liter' || u === 'litre' || u === 'liters' || u === 'litres')
      return { family: 'volume', base: qty * 1000 };
    if (u === 'ml' || u === 'milliliter' || u === 'milliliters')
      return { family: 'volume', base: qty };
    if (u === 'dl') return { family: 'volume', base: qty * 100 };
    if (u === 'cl') return { family: 'volume', base: qty * 10 };
    return null;
  }
  return null;
}

function fromBase(
  base: number,
  family: UnitFamily,
  targetUnit: string
): number | null {
  const u = normUnit(targetUnit);
  if (family === 'count') return base;
  if (family === 'mass') {
    if (u === 'kg' || u === 'kilogram' || u === 'kilograms') return base / 1000;
    if (u === 'g' || u === 'gram' || u === 'grams') return base;
    if (u === 'oz') return base / 28.3495;
    if (u === 'lb' || u === 'lbs') return base / 453.592;
    return null;
  }
  if (family === 'volume') {
    if (u === 'l' || u === 'liter' || u === 'litre' || u === 'liters' || u === 'litres')
      return base / 1000;
    if (u === 'ml' || u === 'milliliter' || u === 'milliliters') return base;
    if (u === 'dl') return base / 100;
    if (u === 'cl') return base / 10;
    return null;
  }
  return null;
}

function rowMatchesIngredient(
  recipeName: string,
  storageDisplayName: string
): boolean {
  const s = storageDisplayName.trim();
  if (!s) return false;
  return storageCoversRecipeName(recipeName, s);
}

export type ComputeRecipeStorageGapsOptions = {
  /** Treat these recipe ingredient ids as having no storage match (user rejected auto-match). */
  forceUnmatchedIngredientIds?: ReadonlySet<string>;
};

export function computeRecipeStorageGaps(
  ingredients: Ingredient[],
  storage: StorageLine[],
  options?: ComputeRecipeStorageGapsOptions
): RecipeStorageRow[] {
  const forceUnmatched = options?.forceUnmatchedIngredientIds;
  return ingredients.map((ing) => {
    const name = ing.name?.trim() ?? '';
    const recipeQty = Number(ing.quantity);
    const recipeUnit = ing.unit?.trim() ?? '';

    if (!name) {
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: false,
        matched: false,
        storage_lines: [],
        have_in_recipe_unit: null,
        shopping_quantity: recipeQty,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: true,
        note: null,
      };
    }

    if (isAlwaysAvailable(name)) {
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: true,
        matched: true,
        storage_lines: [],
        have_in_recipe_unit: null,
        shopping_quantity: 0,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: false,
        note: null,
      };
    }

    if (forceUnmatched?.has(ing.id)) {
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: false,
        matched: false,
        storage_lines: [],
        have_in_recipe_unit: null,
        shopping_quantity: recipeQty,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: false,
        note: null,
      };
    }

    const matching = storage.filter((line) =>
      rowMatchesIngredient(name, line.label)
    );

    if (matching.length === 0) {
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: false,
        matched: false,
        storage_lines: [],
        have_in_recipe_unit: null,
        shopping_quantity: recipeQty,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: false,
        note: null,
      };
    }

    if (allRecipeComponentsCovered(name, storage)) {
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: false,
        matched: true,
        storage_lines: matching,
        have_in_recipe_unit: null,
        shopping_quantity: 0,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: true,
        note: 'Covered by separate pantry items.',
      };
    }

    const roundQty = (q: number) =>
      Math.abs(q - Math.round(q)) < 1e-9
        ? Math.round(q)
        : Math.round(q * 1000) / 1000;

    const axis = pickComparisonAxis(recipeUnit, matching);
    if (axis != null) {
      const recipeOnAxis = amountOnComparisonAxis(
        recipeQty,
        recipeUnit,
        axis,
        name
      );
      if (recipeOnAxis != null) {
        let sumAxis = 0;
        let axisOk = true;
        for (const line of matching) {
          const v = amountOnComparisonAxis(
            line.quantity,
            line.unit ?? '',
            axis,
            name
          );
          if (v == null) {
            axisOk = false;
            break;
          }
          sumAxis += v;
        }
        if (axisOk) {
          const haveInRecipe = amountFromAxisToRecipeUnit(
            sumAxis,
            axis,
            recipeUnit,
            name
          );
          const shortInRecipe = amountFromAxisToRecipeUnit(
            Math.max(0, recipeOnAxis - sumAxis),
            axis,
            recipeUnit,
            name
          );
          if (haveInRecipe != null && shortInRecipe != null) {
            return {
              id: ing.id,
              name,
              quantity: recipeQty,
              unit: recipeUnit,
              always_available: false,
              matched: true,
              storage_lines: matching,
              have_in_recipe_unit: roundQty(haveInRecipe),
              shopping_quantity: roundQty(shortInRecipe),
              shopping_unit: recipeUnit,
              quantity_compare_unreliable: false,
              note: null,
            };
          }
        }
      }
    }

    const recipeBase = toBase(recipeQty, recipeUnit);
    const fam = recipeBase?.family ?? unitFamily(recipeUnit);

    if (!recipeBase || fam === 'unknown' || fam !== recipeBase.family) {
      const labels = matching
        .map((m) => `${m.quantity} ${m.unit || ''} ${m.label}`.trim())
        .slice(0, 4);
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: false,
        matched: true,
        storage_lines: matching,
        have_in_recipe_unit: null,
        shopping_quantity: recipeQty,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: true,
        note:
          labels.length > 0
            ? `You have: ${labels.join('; ')} — units not comparable to the recipe line.`
            : null,
      };
    }

    let sumBase = 0;
    for (const line of matching) {
      const lineBase = toBase(line.quantity, line.unit);
      if (
        lineBase &&
        lineBase.family === recipeBase.family &&
        lineBase.family === fam
      ) {
        sumBase += lineBase.base;
      }
    }

    if (sumBase <= 0) {
      const labels = matching
        .map((m) => `${m.quantity} ${m.unit || ''} ${m.label}`.trim())
        .slice(0, 4);
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: false,
        matched: true,
        storage_lines: matching,
        have_in_recipe_unit: null,
        shopping_quantity: recipeQty,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: true,
        note:
          labels.length > 0
            ? `You have: ${labels.join('; ')} — could not align units with the recipe.`
            : null,
      };
    }

    const haveInRecipe = fromBase(sumBase, fam, recipeUnit);
    if (haveInRecipe === null) {
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: false,
        matched: true,
        storage_lines: matching,
        have_in_recipe_unit: null,
        shopping_quantity: recipeQty,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: true,
        note: null,
      };
    }

    const needBase = recipeBase.base;
    const shortBase = Math.max(0, needBase - sumBase);
    const shortInRecipe = fromBase(shortBase, fam, recipeUnit);
    if (shortInRecipe === null) {
      return {
        id: ing.id,
        name,
        quantity: recipeQty,
        unit: recipeUnit,
        always_available: false,
        matched: true,
        storage_lines: matching,
        have_in_recipe_unit: haveInRecipe,
        shopping_quantity: recipeQty,
        shopping_unit: recipeUnit,
        quantity_compare_unreliable: true,
        note: null,
      };
    }

    return {
      id: ing.id,
      name,
      quantity: recipeQty,
      unit: recipeUnit,
      always_available: false,
      matched: true,
      storage_lines: matching,
      have_in_recipe_unit: roundQty(haveInRecipe),
      shopping_quantity: roundQty(shortInRecipe),
      shopping_unit: recipeUnit,
      quantity_compare_unreliable: false,
      note: null,
    };
  });
}
