import type { RecipeData } from '@/lib/types/recipe';
import { ingredientCoveredByNameSet } from '@/lib/matching/recipe-coverage';
import type {
  DiscoverDietKey,
  DiscoverHealthLabel,
  DiscoverRecipeAugmentation,
} from '@/lib/discover/types';

const MEAT_KEYWORDS = [
  'beef',
  'pork',
  'chicken',
  'turkey',
  'duck',
  'lamb',
  'bacon',
  'ham',
  'sausage',
  'prosciutto',
  'salami',
  'pepperoni',
  'meatball',
];

const FISH_KEYWORDS = [
  'fish',
  'salmon',
  'tuna',
  'anchovy',
  'anchovies',
  'cod',
  'sardine',
  'sardines',
  'shrimp',
  'prawn',
  'prawns',
  'mussel',
  'oyster',
];

const DAIRY_KEYWORDS = [
  'milk',
  'butter',
  'cream',
  'cheese',
  'yogurt',
  'yoghurt',
  'ricotta',
  'mozzarella',
  'parmesan',
  'paneer',
  'ghee',
];

const GLUTEN_KEYWORDS = [
  'wheat',
  'flour',
  'breadcrumbs',
  'breadcrumb',
  'bread',
  'pasta',
  'noodle',
  'soy sauce',
  'barley',
  'rye',
  'tortilla',
];

const NUT_KEYWORDS = [
  'almond',
  'cashew',
  'hazelnut',
  'pecan',
  'walnut',
  'pistachio',
  'peanut',
  'nut butter',
  'macadamia',
];

const EGG_KEYWORDS = ['egg', 'eggs', 'mayonnaise', 'mayo'];
const SOY_KEYWORDS = ['soy', 'tofu', 'tempeh', 'miso', 'edamame', 'soy sauce'];
const VEGAN_EXTRAS = ['honey', 'gelatin', 'gelatine'];
const HIGH_SUGAR_KEYWORDS = [
  'cake',
  'cookie',
  'dessert',
  'brownie',
  'syrup',
  'icing',
  'frosting',
  'jam',
  'jelly',
  'chocolate',
];

const HARD_TO_FIND_KEYWORDS = [
  'lemongrass',
  'gochujang',
  'galangal',
  'sumac',
  'tahini',
  'nori',
  'kimchi',
  'mirin',
  'rice paper',
  'harissa',
  'miso',
];

const SEASONAL_KEYWORDS = [
  'asparagus',
  'spinach',
  'radish',
  'pea',
  'peas',
  'strawberry',
  'spring onion',
  'cabbage',
  'carrot',
  'mushroom',
];

const SUBSTITUTIONS: Array<{ match: RegExp; hint: string }> = [
  { match: /\bbuttermilk\b/i, hint: 'Swap buttermilk for yogurt plus a little water.' },
  { match: /\bmirin\b/i, hint: 'Try a small splash of white wine and a pinch of sugar.' },
  { match: /\btahini\b/i, hint: 'Unsweetened peanut butter can work in sauces.' },
  { match: /\blemongrass\b/i, hint: 'Use lime zest plus a little ginger for a similar lift.' },
];

function normalize(name: string): string {
  return name.trim().toLowerCase();
}

function hasKeyword(names: string[], keywords: string[]): boolean {
  return names.some((name) => keywords.some((keyword) => name.includes(keyword)));
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function scoreHealth(input: {
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  mealKcalTarget?: number | null;
}): { healthScore: number; healthLabel: DiscoverHealthLabel; lowerSugar: boolean } {
  const calories = input.calories ?? null;
  const protein = input.protein ?? null;
  const carbs = input.carbs ?? null;
  const fat = input.fat ?? null;

  let score = 58;

  if (input.mealKcalTarget && calories != null && calories > 0) {
    const diffRatio = Math.abs(calories - input.mealKcalTarget) / input.mealKcalTarget;
    if (diffRatio <= 0.12) score += 18;
    else if (calories < input.mealKcalTarget) score += 10;
    else if (diffRatio <= 0.28) score += 2;
    else score -= 12;
  } else if (calories != null) {
    if (calories <= 650) score += 8;
    else if (calories >= 900) score -= 12;
  }

  if (protein != null) {
    if (protein >= 28) score += 16;
    else if (protein >= 20) score += 10;
    else if (protein <= 8) score -= 6;
  }

  if (carbs != null && carbs <= 35) score += 4;
  if (fat != null && fat <= 24) score += 3;

  const healthScore = clampScore(score);
  const lowerSugar = (carbs ?? 999) <= 35;

  let healthLabel: DiscoverHealthLabel = 'neutral';
  if (protein != null && protein >= 28) {
    healthLabel = 'higher_protein';
  } else if (input.mealKcalTarget && calories != null && calories <= input.mealKcalTarget * 0.85) {
    healthLabel = 'lighter';
  } else if (input.mealKcalTarget && calories != null) {
    const diffRatio = Math.abs(calories - input.mealKcalTarget) / input.mealKcalTarget;
    healthLabel = diffRatio <= 0.15 ? 'good_fit' : 'balanced';
  } else if (healthScore >= 62) {
    healthLabel = 'balanced';
  }

  return { healthScore, healthLabel, lowerSugar };
}

export function inferDietaryFlags(ingredientNames: string[]): Partial<Record<DiscoverDietKey, boolean>> {
  const names = ingredientNames.map(normalize);
  const hasMeat = hasKeyword(names, MEAT_KEYWORDS);
  const hasFish = hasKeyword(names, FISH_KEYWORDS);
  const hasDairy = hasKeyword(names, DAIRY_KEYWORDS);
  const hasGluten = hasKeyword(names, GLUTEN_KEYWORDS);
  const hasNuts = hasKeyword(names, NUT_KEYWORDS);
  const hasEgg = hasKeyword(names, EGG_KEYWORDS);
  const hasSoy = hasKeyword(names, SOY_KEYWORDS);
  const hasVeganExtra = hasKeyword(names, VEGAN_EXTRAS);

  return {
    vegetarian: !hasMeat && !hasFish,
    vegan: !hasMeat && !hasFish && !hasDairy && !hasEgg && !hasSoy && !hasVeganExtra,
    dairy_free: !hasDairy,
    gluten_free: !hasGluten,
    nut_free: !hasNuts,
    egg_free: !hasEgg,
    soy_free: !hasSoy,
    pescatarian: !hasMeat,
  };
}

export function totalRecipeMinutes(recipe: {
  prep_time?: number | null;
  cook_time?: number | null;
}): number | null {
  const prep = typeof recipe.prep_time === 'number' ? recipe.prep_time : null;
  const cook = typeof recipe.cook_time === 'number' ? recipe.cook_time : null;
  if (prep == null && cook == null) return null;
  return (prep ?? 0) + (cook ?? 0);
}

export function buildDiscoverAugmentation(input: {
  recipeData?: RecipeData | null;
  pantryNames?: string[] | null;
  storeNames?: string[] | null;
  mealKcalTarget?: number | null;
  pantryCoverage?: number;
  storeCoverage?: number;
}): DiscoverRecipeAugmentation {
  const ingredientNames = (input.recipeData?.ingredients || [])
    .map((ingredient) => ingredient.name)
    .filter((name) => name?.trim())
    .map(normalize);

  const pantryMatching = input.pantryNames
    ? ingredientNames.filter((name) => ingredientCoveredByNameSet(name, new Set(input.pantryNames)))
    : [];
  const pantryMissing = input.pantryNames
    ? ingredientNames.filter((name) => !ingredientCoveredByNameSet(name, new Set(input.pantryNames)))
    : [];
  const storeMissingAvailable = input.storeNames
    ? pantryMissing.filter((name) => ingredientCoveredByNameSet(name, new Set(input.storeNames)))
    : [];

  const hardToFindCount = pantryMissing.filter((name) =>
    HARD_TO_FIND_KEYWORDS.some((keyword) => name.includes(keyword))
  ).length;
  const seasonalNow = ingredientNames.some((name) =>
    SEASONAL_KEYWORDS.some((keyword) => name.includes(keyword))
  );

  const nutrition = input.recipeData?.nutrition?.perServing;
  const nutritionMeta = input.recipeData?.nutrition?.meta;
  const calories = Number.isFinite(nutrition?.calories) ? nutrition?.calories ?? null : null;
  const protein = Number.isFinite(nutrition?.protein) ? nutrition?.protein ?? null : null;
  const carbs = Number.isFinite(nutrition?.carbs) ? nutrition?.carbs ?? null : null;
  const fat = Number.isFinite(nutrition?.fat) ? nutrition?.fat ?? null : null;

  const { healthScore, healthLabel, lowerSugar } = scoreHealth({
    calories,
    protein,
    carbs,
    fat,
    mealKcalTarget: input.mealKcalTarget,
  });

  const availabilityNotes: string[] = [];
  if (pantryMatching.length > 0) {
    availabilityNotes.push(`Uses ${pantryMatching.length} ingredient${pantryMatching.length === 1 ? '' : 's'} from your fridge`);
  }
  if (input.storeNames && pantryMissing.length > 0 && storeMissingAvailable.length === pantryMissing.length) {
    availabilityNotes.push('Everything available at your store');
  }
  if (hardToFindCount > 0) {
    availabilityNotes.push(`${hardToFindCount} hard-to-find ingredient${hardToFindCount === 1 ? '' : 's'}`);
  }
  if (seasonalNow) {
    availabilityNotes.push('Seasonal now');
  }

  const substitutionHints = pantryMissing
    .map((name) => SUBSTITUTIONS.find((entry) => entry.match.test(name))?.hint)
    .filter((hint, index, arr): hint is string => Boolean(hint) && arr.indexOf(hint) === index)
    .slice(0, 2);

  return {
    pantry_matched_count: input.pantryNames ? pantryMatching.length : undefined,
    missing_ingredient_count: input.pantryNames ? pantryMissing.length : undefined,
    missing_ingredient_sample: input.pantryNames ? pantryMissing.slice(0, 3) : undefined,
    store_missing_available_count: input.storeNames ? storeMissingAvailable.length : undefined,
    all_missing_available_at_store: input.storeNames
      ? pantryMissing.length === 0 || storeMissingAvailable.length === pantryMissing.length
      : undefined,
    calories_per_serving: calories,
    calories_estimated:
      nutritionMeta?.isEstimated === true || nutritionMeta?.source === 'estimated',
    protein_g_per_serving: protein,
    carbs_g_per_serving: carbs,
    fat_g_per_serving: fat,
    health_score: healthScore,
    health_label: healthLabel,
    dietary_flags: inferDietaryFlags(ingredientNames),
    availability_notes: availabilityNotes,
    substitution_hints: substitutionHints,
    seasonal_now: seasonalNow,
    lower_sugar: lowerSugar && !hasKeyword(ingredientNames, HIGH_SUGAR_KEYWORDS),
  };
}
