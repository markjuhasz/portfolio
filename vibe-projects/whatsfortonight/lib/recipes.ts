import { sql } from '@/lib/db';
import { Recipe } from '@/lib/types/recipe';
import { getUserPreferences } from './preferences';
import { searchExternalRecipes } from '@/lib/recipes/external-apis';
import { transformExternalRecipes } from '@/lib/recipes/api-transformers';

/**
 * Get recipes for swiping session based on user preferences
 */
export async function getRecipesForSwiping(
  userId: string,
  excludeRecipeIds: string[] = [],
  limit: number = 20
): Promise<Recipe[]> {
  const preferences = await getUserPreferences(userId);
  const likedIngredients = preferences.liked_ingredients || [];
  const likedCuisines = preferences.liked_cuisines || [];

  const allRecipes =
    excludeRecipeIds.length > 0
      ? await sql`
          SELECT * FROM public.recipes
          WHERE NOT (id = ANY(${excludeRecipeIds}::uuid[]))
          LIMIT ${limit * 2}
        `
      : await sql`
          SELECT * FROM public.recipes
          LIMIT ${limit * 2}
        `;

  if (!allRecipes?.length) {
    return [];
  }

  const scoredRecipes = allRecipes.map((row) => {
    const recipe = row as Recipe;
    let score = 0;

    if (recipe.cuisine && likedCuisines.includes(recipe.cuisine)) {
      score += 10;
    }

    if (recipe.recipe_data && recipe.recipe_data.ingredients) {
      const recipeIngredients = recipe.recipe_data.ingredients as Array<{
        name: string;
      }>;
      recipeIngredients.forEach((ingredient) => {
        const ingredientName = ingredient.name.toLowerCase().trim();
        if (
          likedIngredients.some(
            (liked) => liked.toLowerCase().trim() === ingredientName
          )
        ) {
          score += 5;
        }
      });
    }

    return { recipe, score };
  });

  scoredRecipes.sort((a, b) => {
    if (a.score !== b.score) {
      return b.score - a.score;
    }
    return Math.random() - 0.5;
  });

  const selectedRecipes = scoredRecipes
    .slice(0, Math.min(limit, scoredRecipes.length))
    .map((item) => item.recipe);

  for (let i = selectedRecipes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [selectedRecipes[i], selectedRecipes[j]] = [
      selectedRecipes[j],
      selectedRecipes[i],
    ];
  }

  return selectedRecipes;
}

export async function getRecipeAverageRating(
  recipeId: string
): Promise<number | null> {
  const rows = await sql`
    SELECT rating FROM public.recipe_ratings WHERE recipe_id = ${recipeId}::uuid
  `;
  if (!rows?.length) return null;
  const sum = rows.reduce(
    (acc, item) => acc + (item as { rating: number }).rating,
    0
  );
  return Math.round((sum / rows.length) * 10) / 10;
}

export async function hasUserLikedRecipe(
  userId: string,
  recipeId: string
): Promise<boolean> {
  const rows = await sql`
    SELECT id FROM public.recipe_likes
    WHERE user_id = ${userId}::uuid AND recipe_id = ${recipeId}::uuid
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function getUserRating(
  userId: string,
  recipeId: string
): Promise<number | null> {
  const rows = await sql`
    SELECT rating FROM public.recipe_ratings
    WHERE user_id = ${userId}::uuid AND recipe_id = ${recipeId}::uuid
    LIMIT 1
  `;
  const row = rows[0] as { rating: number } | undefined;
  return row?.rating ?? null;
}

export async function getRecipesWithUploaderInfo(
  recipeIds?: string[]
): Promise<Array<Recipe & { uploader_email?: string | null }>> {
  const recipes =
    recipeIds && recipeIds.length > 0
      ? await sql`
          SELECT * FROM public.recipes
          WHERE id = ANY(${recipeIds}::uuid[])
        `
      : await sql`SELECT * FROM public.recipes`;

  if (!recipes?.length) {
    return [];
  }

  const userIds = [
    ...new Set(
      recipes.map((r) => (r as { user_id: string | null }).user_id).filter(Boolean)
    ),
  ] as string[];

  const userProfilesMap = new Map<string, string | null>();
  if (userIds.length > 0) {
    const profiles = await sql`
      SELECT id, email FROM public.user_profiles
      WHERE id = ANY(${userIds}::uuid[])
    `;
    profiles.forEach((profile) => {
      const p = profile as { id: string; email: string | null };
      userProfilesMap.set(p.id, p.email);
    });
  }

  return recipes.map((row) => {
    const recipe = row as Recipe & { user_id: string | null };
    return {
      ...recipe,
      uploader_email: recipe.user_id
        ? userProfilesMap.get(recipe.user_id) || null
        : null,
    };
  });
}

export async function getUserUploadedRecipes(
  userId: string,
  limit?: number
): Promise<Array<Recipe & { uploader_email?: string | null }>> {
  const recipes = limit
    ? await sql`
        SELECT * FROM public.recipes
        WHERE user_id = ${userId}::uuid
        ORDER BY created_at DESC
        LIMIT ${limit}
      `
    : await sql`
        SELECT * FROM public.recipes
        WHERE user_id = ${userId}::uuid
        ORDER BY created_at DESC
      `;

  if (!recipes?.length) {
    return [];
  }

  const profileRows = await sql`
    SELECT email FROM public.user_profiles WHERE id = ${userId}::uuid LIMIT 1
  `;
  const email =
    (profileRows[0] as { email: string | null } | undefined)?.email ?? null;

  return recipes.map((row) => {
    const recipe = row as Recipe;
    return {
    ...recipe,
    uploader_email: email,
    };
  });
}

export async function getUserLikedRecipes(
  userId: string,
  limit?: number
): Promise<Array<Recipe & { uploader_email?: string | null }>> {
  const likes = await sql`
    SELECT recipe_id FROM public.recipe_likes WHERE user_id = ${userId}::uuid
  `;
  if (!likes?.length) {
    return [];
  }

  const recipeIds = likes.map((l) => (l as { recipe_id: string }).recipe_id);

  const recipes = limit
    ? await sql`
        SELECT * FROM public.recipes
        WHERE id = ANY(${recipeIds}::uuid[])
        ORDER BY created_at DESC
        LIMIT ${limit}
      `
    : await sql`
        SELECT * FROM public.recipes
        WHERE id = ANY(${recipeIds}::uuid[])
        ORDER BY created_at DESC
      `;

  if (!recipes?.length) {
    return [];
  }

  const userIds = [
    ...new Set(
      recipes.map((r) => (r as { user_id: string | null }).user_id).filter(Boolean)
    ),
  ] as string[];

  const userProfilesMap = new Map<string, string | null>();
  if (userIds.length > 0) {
    const profiles = await sql`
      SELECT id, email FROM public.user_profiles
      WHERE id = ANY(${userIds}::uuid[])
    `;
    profiles.forEach((profile) => {
      const p = profile as { id: string; email: string | null };
      userProfilesMap.set(p.id, p.email);
    });
  }

  return recipes.map((row) => {
    const recipe = row as Recipe & { user_id: string | null };
    return {
    ...recipe,
    uploader_email: recipe.user_id
      ? userProfilesMap.get(recipe.user_id) || null
      : null,
    };
  });
}

export async function searchExternalRecipesHelper(options: {
  query?: string;
  cuisine?: string;
  diet?: string;
  maxPrepTime?: number;
  maxResults?: number;
  ingredients?: string[];
}): Promise<Array<Recipe & { provider?: string; isExternal?: boolean }>> {
  const externalRecipes = await searchExternalRecipes(options);
  const transformed = transformExternalRecipes(externalRecipes);

  return externalRecipes.map((external, index) => {
    const transformedRecipe = transformed[index];
    return {
      id: `external-${external.provider}-${external.id}`,
      user_id: null,
      title: transformedRecipe.title,
      description: transformedRecipe.description,
      image_url: external.image || null,
      source_url: external.sourceUrl || null,
      base_servings: transformedRecipe.baseServings,
      prep_time: transformedRecipe.prepTime,
      cook_time: transformedRecipe.cookTime,
      difficulty: transformedRecipe.difficulty,
      cuisine: transformedRecipe.cuisine,
      category: transformedRecipe.category,
      recipe_data: {
        ingredients: transformedRecipe.ingredients,
        instructions: transformedRecipe.instructions,
        nutrition: transformedRecipe.nutrition,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      provider: external.provider,
      isExternal: true,
    } as Recipe & { provider?: string; isExternal?: boolean };
  });
}
