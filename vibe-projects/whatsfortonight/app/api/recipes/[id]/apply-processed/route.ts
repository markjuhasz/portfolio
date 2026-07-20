import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { processedRecipeInputSchema } from '@/lib/schemas/processed-recipe-input';
import type { Ingredient, RecipeData } from '@/lib/types/recipe';

const ApplyProcessedSchema = z.object({
  processedRecipe: processedRecipeInputSchema,
});

type RecipeRow = {
  id: string;
  user_id: string | null;
  title: string;
  description: string | null;
  base_servings: number;
  prep_time: number | null;
  cook_time: number | null;
  difficulty: string | null;
  cuisine: string | null;
  category: string | null;
  recipe_data: RecipeData | null;
  source_url: string | null;
};

function hasMeaningfulIngredients(ingredients: Ingredient[] | null | undefined): boolean {
  if (!ingredients?.length) return false;
  return ingredients.some((ingredient) => {
    const name = ingredient.name.trim().toLowerCase();
    return name && name !== 'see source recipe for ingredients';
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const rows = await sql`
      SELECT *
      FROM public.recipes
      WHERE id = ${id}::uuid
      LIMIT 1
    `;
    const existing = rows[0] as RecipeRow | undefined;
    if (!existing) {
      return NextResponse.json({ error: 'Recipe not found' }, { status: 404 });
    }

    // Allow owners, and allow authenticated users to improve global/public corpus rows.
    if (existing.user_id && existing.user_id !== user.id) {
      return NextResponse.json(
        { error: 'You can only update your own recipes' },
        { status: 403 }
      );
    }

    const payload = ApplyProcessedSchema.parse(await request.json());
    const processed = payload.processedRecipe;

    const existingData: RecipeData =
      existing.recipe_data ?? {
        ingredients: [],
        instructions: { detailed: [], shortened: [] },
        nutrition: { perServing: { calories: 0, protein: 0, carbs: 0, fat: 0 } },
      };

    const mergedData: RecipeData = {
      ...existingData,
      // Keep parsed instructions as authoritative result of URL + Groq pass.
      instructions: processed.instructions,
      // Keep existing ingredients when they are already meaningful.
      ingredients: hasMeaningfulIngredients(existingData.ingredients)
        ? existingData.ingredients
        : processed.ingredients,
      nutrition: existingData.nutrition ?? processed.nutrition,
    };

    const updatedRows = await sql`
      UPDATE public.recipes
      SET
        description = COALESCE(description, ${processed.description || null}),
        base_servings = CASE
          WHEN base_servings IS NULL OR base_servings <= 0 THEN ${processed.baseServings}
          ELSE base_servings
        END,
        prep_time = COALESCE(prep_time, ${processed.prepTime}),
        cook_time = COALESCE(cook_time, ${processed.cookTime}),
        difficulty = COALESCE(difficulty, ${processed.difficulty}),
        cuisine = COALESCE(NULLIF(cuisine, ''), ${processed.cuisine || null}),
        category = COALESCE(NULLIF(category, ''), ${processed.category || null}),
        recipe_data = ${JSON.stringify(mergedData)}::jsonb,
        updated_at = NOW()
      WHERE id = ${id}::uuid
      RETURNING *
    `;

    return NextResponse.json({ recipe: updatedRows[0] });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request', details: error.flatten() },
        { status: 400 }
      );
    }
    console.error('POST /api/recipes/[id]/apply-processed', error);
    return NextResponse.json(
      { error: 'Failed to apply processed recipe data' },
      { status: 500 }
    );
  }
}

