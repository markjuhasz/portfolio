import type { DiscoverDietKey, DiscoverFilterOptions } from '@/lib/discover/types';

const DIETARY_QUERY_KEYS: DiscoverDietKey[] = [
  'vegetarian',
  'vegan',
  'dairy_free',
  'gluten_free',
  'nut_free',
  'egg_free',
  'soy_free',
  'pescatarian',
];

function parseOptionalNumber(value: string | null): number | undefined {
  if (value == null || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseOptionalRatio(value: string | null): number | undefined {
  const parsed = parseOptionalNumber(value);
  if (parsed == null) return undefined;
  return Math.max(0, Math.min(1, parsed));
}

function parseBoolean(value: string | null): boolean {
  return value === 'true' || value === '1';
}

function splitListParam(...values: Array<string | null>): string[] {
  return values
    .flatMap((value) => (value ?? '').split(','))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function parseMealKcalTarget(searchParams: URLSearchParams): number | undefined {
  return parseOptionalNumber(searchParams.get('meal_kcal_target'));
}

export function parseDiscoverFilterOptions(
  searchParams: URLSearchParams
): DiscoverFilterOptions {
  const cuisines = splitListParam(searchParams.get('cuisine'), searchParams.get('cuisines'));
  const includeIngredients = splitListParam(
    searchParams.get('includeIngredients'),
    searchParams.get('ingredientsInclude')
  );
  const excludeIngredients = splitListParam(
    searchParams.get('excludeIngredients'),
    searchParams.get('ingredientsExclude')
  );
  const dietary = Object.fromEntries(
    DIETARY_QUERY_KEYS.map((key) => [key, parseBoolean(searchParams.get(key))])
  ) as Partial<Record<DiscoverDietKey, boolean>>;

  return {
    cuisine: cuisines[0] ?? undefined,
    cuisines: cuisines.length > 0 ? cuisines : undefined,
    includeIngredients: includeIngredients.length > 0 ? includeIngredients : undefined,
    excludeIngredients: excludeIngredients.length > 0 ? excludeIngredients : undefined,
    maxPrepTime: parseOptionalNumber(searchParams.get('maxPrepTime')),
    difficulty: searchParams.get('difficulty')?.trim() || undefined,
    mealType:
      searchParams.get('mealType')?.trim() ||
      searchParams.get('category')?.trim() ||
      undefined,
    maxCalories:
      parseOptionalNumber(searchParams.get('maxCalories')) ??
      parseOptionalNumber(searchParams.get('underKcal')),
    minProtein: parseOptionalNumber(searchParams.get('minProtein')),
    minPantryCoverage: parseOptionalRatio(searchParams.get('minPantryCoverage')),
    storeMatchMin: parseOptionalRatio(searchParams.get('storeMatchMin')),
    storeMatchOnly: parseBoolean(searchParams.get('storeMatchOnly')),
    highProtein: parseBoolean(searchParams.get('highProtein')),
    lowerSugar: parseBoolean(searchParams.get('lowerSugar')),
    healthierFirst: parseBoolean(searchParams.get('healthierFirst')),
    dietary,
  };
}
