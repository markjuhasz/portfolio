import type { ExternalRecipe } from '@/lib/types/external-recipe';
import type { NormalizedExternalRecipe } from '@/lib/schemas/recipe.schema';

function parseInstructionsFromMeal(strInstructions: string | undefined): string[] {
  if (!strInstructions) return ['Follow the recipe instructions from the source website.'];
  let instructions = strInstructions
    .split(/\n+/)
    .map((line: string) => line.trim())
    .filter((line: string) => line.length > 0);

  if (instructions.length === 1 && instructions[0].length > 100) {
    const stepPattern = /(?:^|\n)\s*(\d+[\.\)]\s*|Step\s+\d+[:\-]\s*|-\s*)/i;
    const parts = instructions[0].split(stepPattern);
    if (parts.length > 1) {
      instructions = parts
        .filter((part: string) => {
          const trimmed = part.trim();
          return trimmed.length > 10 && !/^\d+$/.test(trimmed);
        })
        .map((part: string) => part.trim().replace(/^\d+[\.\)]\s*/i, '').trim())
        .filter((part: string) => part.length > 10);
    } else {
      instructions = instructions[0]
        .split(/\.\s+/)
        .map((sentence: string) => sentence.trim())
        .filter((sentence: string) => sentence.length > 20);
    }
  }

  instructions = instructions.filter((instruction) => {
    const text = instruction.trim();
    if (!text || /^\d+$/.test(text)) return false;
    if (text.length < 10) {
      const meaningfulShort =
        /^(add|mix|stir|heat|cook|bake|fry|boil|simmer|chop|dice|slice|peel|grate|season|salt|pepper)/i.test(
          text
        );
      if (!meaningfulShort) return false;
    }
    if (text.length < 20 && text === text.toUpperCase() && /^[A-Z\s]+$/.test(text)) {
      return false;
    }
    return true;
  });

  if (instructions.length === 0) {
    instructions = ['Follow the recipe instructions from the source website.'];
  }
  return instructions;
}

/**
 * Parse TheMealDB strMeasure* strings (e.g. "3/4 cup", "1 1/2 tablespoons", "100g", "½ tsp").
 */
export function parseTheMealDbMeasure(raw: string): {
  amount: number | undefined;
  unit: string | undefined;
} {
  let s = raw.trim().replace(/\s+/g, ' ');
  if (!s) return { amount: undefined, unit: undefined };

  const unicodeFrac: Record<string, number> = {
    '½': 0.5,
    '⅓': 1 / 3,
    '⅔': 2 / 3,
    '¼': 0.25,
    '¾': 0.75,
    '⅛': 0.125,
    '⅜': 0.375,
    '⅝': 0.625,
    '⅞': 0.875,
  };
  let leading = 0;
  const first = s[0];
  if (first && unicodeFrac[first] != null) {
    leading = unicodeFrac[first];
    s = s.slice(1).trim();
  }
  if (!s && leading > 0) {
    return { amount: leading, unit: undefined };
  }

  // "1 1/2 cups" | "2 3/4 tbsp"
  let m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)\s+(.+)$/);
  if (m) {
    const whole = parseInt(m[1], 10);
    const num = parseInt(m[2], 10);
    const den = parseInt(m[3], 10);
    const u = m[4].trim();
    if (den > 0) {
      return {
        amount: leading + whole + num / den,
        unit: u || undefined,
      };
    }
  }

  // "3/4 cup" | "1/2 teaspoon"
  m = s.match(/^(\d+)\s*\/\s*(\d+)\s+(.+)$/);
  if (m) {
    const num = parseInt(m[1], 10);
    const den = parseInt(m[2], 10);
    const u = m[3].trim();
    if (den > 0) {
      return {
        amount: leading + num / den,
        unit: u || undefined,
      };
    }
  }

  // "100g" | "2oz" (no space)
  m = s.match(/^(\d+(?:\.\d+)?)([a-zA-Z]+)$/i);
  if (m) {
    return {
      amount: leading + parseFloat(m[1]),
      unit: m[2].toLowerCase(),
    };
  }

  // Leading unicode fraction + "cup ..."
  if (leading > 0) {
    m = s.match(/^(.+)$/);
    if (m) {
      const u = m[1].trim();
      return { amount: leading, unit: u || undefined };
    }
  }

  // "2 tablespoons" | "1 cup" | "400 ml"
  m = s.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
  if (m) {
    return {
      amount: parseFloat(m[1]),
      unit: m[2].trim() || undefined,
    };
  }

  // Single leading number only (e.g. "2" for pieces) — treat rest as freeform unit text
  m = s.match(/^(\d+(?:\.\d+)?)$/);
  if (m) {
    return { amount: parseFloat(m[1]), unit: undefined };
  }

  // Descriptive measure without digits: "Pinch", "Dash", "To taste"
  return { amount: undefined, unit: s };
}

function ingredientsFromMeal(meal: Record<string, unknown>) {
  const ingredients: Array<{ name: string; amount?: number; unit?: string }> = [];
  for (let i = 1; i <= 20; i++) {
    const ingredient = meal[`strIngredient${i}`];
    const measure = meal[`strMeasure${i}`];
    if (ingredient && typeof ingredient === 'string' && ingredient.trim()) {
      const name = ingredient.trim();
      let amount: number | undefined;
      let unit: string | undefined;

      if (measure && typeof measure === 'string') {
        const trimmedMeasure = measure.trim();
        if (trimmedMeasure) {
          const parsed = parseTheMealDbMeasure(trimmedMeasure);
          amount = parsed.amount;
          unit = parsed.unit;
          if (amount == null && !unit) {
            ingredients.push({
              name: `${trimmedMeasure} ${name}`.trim(),
            });
            continue;
          }
        }
      }

      ingredients.push({
        name,
        amount,
        unit,
      });
    }
  }
  return ingredients;
}

/** Full TheMealDB meal (lookup) → ExternalRecipe */
export function themealdbMealToExternalRecipe(meal: Record<string, unknown>): ExternalRecipe {
  const instructions = parseInstructionsFromMeal(
    typeof meal.strInstructions === 'string' ? meal.strInstructions : undefined
  );
  const id = String(meal.idMeal ?? '');
  const sourceFromApi =
    typeof meal.strSource === 'string' && meal.strSource.trim()
      ? meal.strSource.trim()
      : typeof meal.strYoutube === 'string' && meal.strYoutube.trim()
        ? meal.strYoutube.trim()
        : id
          ? `https://www.themealdb.com/meal/${encodeURIComponent(id)}`
          : undefined;
  return {
    id,
    title: String(meal.strMeal ?? 'Untitled'),
    description:
      typeof meal.strInstructions === 'string'
        ? meal.strInstructions.substring(0, 500)
        : undefined,
    image: typeof meal.strMealThumb === 'string' ? meal.strMealThumb : undefined,
    sourceUrl: sourceFromApi,
    cuisine: typeof meal.strArea === 'string' ? meal.strArea : undefined,
    category: typeof meal.strCategory === 'string' ? meal.strCategory : undefined,
    ingredients: ingredientsFromMeal(meal),
    instructions,
    provider: 'themealdb',
  };
}

/** Search result row (minimal) → ExternalRecipe */
export function themealdbSearchHitToExternalRecipe(meal: Record<string, unknown>): ExternalRecipe {
  const id = String(meal.idMeal ?? '');
  const sourceFromApi =
    typeof meal.strSource === 'string' && meal.strSource.trim()
      ? meal.strSource.trim()
      : typeof meal.strYoutube === 'string' && meal.strYoutube.trim()
        ? meal.strYoutube.trim()
        : id
          ? `https://www.themealdb.com/meal/${encodeURIComponent(id)}`
          : undefined;
  return {
    id,
    title: String(meal.strMeal ?? 'Untitled'),
    description:
      typeof meal.strInstructions === 'string'
        ? meal.strInstructions.substring(0, 200)
        : undefined,
    image: typeof meal.strMealThumb === 'string' ? meal.strMealThumb : undefined,
    sourceUrl: sourceFromApi,
    cuisine: typeof meal.strArea === 'string' ? meal.strArea : undefined,
    provider: 'themealdb',
  };
}

export function normalizedToExternalRecipe(n: NormalizedExternalRecipe): ExternalRecipe {
  return {
    id: n.external_id,
    title: n.title,
    description: n.description,
    image: n.image_url ?? undefined,
    sourceUrl: n.source_url,
    prepTime: n.prep_time_min,
    cookTime: n.cook_time_min,
    servings: n.servings,
    cuisine: n.cuisine,
    category: n.category,
    ingredients: n.ingredients,
    instructions: n.instruction_lines,
    nutrition: n.nutrition,
    provider: n.external_source,
  };
}
