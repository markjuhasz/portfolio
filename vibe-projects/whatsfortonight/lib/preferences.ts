import { sql } from '@/lib/db';
import { UserProfile } from '@/lib/types/database';

export async function aggregateUserPreferences(
  userId: string
): Promise<UserProfile['preferences_json']> {
  const likes = await sql`
    SELECT recipe_id FROM public.recipe_likes WHERE user_id = ${userId}::uuid
  `;

  if (!likes?.length) {
    return {
      liked_ingredients: [],
      liked_cuisines: [],
      ingredient_counts: {},
    };
  }

  const recipeIds = likes.map((l) => (l as { recipe_id: string }).recipe_id);

  const recipes = await sql`
    SELECT recipe_data, cuisine FROM public.recipes
    WHERE id = ANY(${recipeIds}::uuid[])
  `;

  if (!recipes?.length) {
    return {
      liked_ingredients: [],
      liked_cuisines: [],
      ingredient_counts: {},
    };
  }

  const ingredientCounts: Record<string, number> = {};
  const cuisineSet = new Set<string>();

  recipes.forEach((row) => {
    const recipe = row as {
      cuisine: string | null;
      recipe_data: { ingredients?: Array<{ name: string }> } | null;
    };
    if (recipe.cuisine) {
      cuisineSet.add(recipe.cuisine);
    }

    if (recipe.recipe_data?.ingredients) {
      recipe.recipe_data.ingredients.forEach((ingredient: { name: string }) => {
        const ingredientName = ingredient.name.toLowerCase().trim();
        ingredientCounts[ingredientName] =
          (ingredientCounts[ingredientName] || 0) + 1;
      });
    }
  });

  const sortedIngredients = Object.entries(ingredientCounts)
    .sort(([, a], [, b]) => b - a)
    .map(([name]) => name);

  return {
    liked_ingredients: sortedIngredients,
    liked_cuisines: Array.from(cuisineSet),
    ingredient_counts: ingredientCounts,
  };
}

export async function updateUserPreferences(userId: string): Promise<void> {
  const aggregated = await aggregateUserPreferences(userId);

  const existing = await sql`
    SELECT preferences_json FROM public.user_profiles
    WHERE id = ${userId}::uuid
    LIMIT 1
  `;
  const prevRow = existing[0] as
    | { preferences_json: Record<string, unknown> | null }
    | undefined;
  const prev = prevRow?.preferences_json ?? {};
  const merged = { ...prev, ...aggregated };

  await sql`
    INSERT INTO public.user_profiles (id, preferences_json, updated_at)
    VALUES (${userId}::uuid, ${JSON.stringify(merged)}::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET
      preferences_json = EXCLUDED.preferences_json,
      updated_at = NOW()
  `;
}

export async function getUserPreferences(
  userId: string
): Promise<UserProfile['preferences_json']> {
  const rows = await sql`
    SELECT preferences_json FROM public.user_profiles
    WHERE id = ${userId}::uuid
    LIMIT 1
  `;

  const row = rows[0] as
    | { preferences_json: UserProfile['preferences_json'] | null }
    | undefined;

  if (!row) {
    return {
      liked_ingredients: [],
      liked_cuisines: [],
      ingredient_counts: {},
    };
  }

  return (
    row.preferences_json || {
      liked_ingredients: [],
      liked_cuisines: [],
      ingredient_counts: {},
    }
  );
}
