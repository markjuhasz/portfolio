import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import { buildShoppingPreviewForRecipe } from '@/lib/shopping/from-plan';
import type { Ingredient } from '@/lib/types/recipe';
import { isDatabaseRecipeId } from '@/lib/recipes/recipe-id';
import { sql } from '@/lib/db';

const IngredientSchema = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.coerce.number(),
  unit: z.string(),
  notes: z.string().nullable().optional(),
  group: z.string().nullable().optional(),
});

const BodySchema = z.object({
  store_id: z.string().uuid(),
  recipe_id: z.string().optional(),
  ingredients: z.array(IngredientSchema).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    const body = await request.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { store_id, recipe_id, ingredients: bodyIngredients } = parsed.data;

    let ingredients: Ingredient[] | null = bodyIngredients ?? null;

    if (!ingredients?.length && recipe_id) {
      if (!isDatabaseRecipeId(recipe_id)) {
        return NextResponse.json(
          { error: 'recipe_id must be a database UUID when ingredients are omitted' },
          { status: 400 }
        );
      }
      const rows = await sql`
        SELECT recipe_data FROM public.recipes WHERE id = ${recipe_id}::uuid LIMIT 1
      `;
      const row = rows[0] as { recipe_data: { ingredients?: Ingredient[] } } | undefined;
      const list = row?.recipe_data?.ingredients;
      ingredients = Array.isArray(list) ? list : [];
    }

    if (!ingredients?.length) {
      return NextResponse.json(
        { error: 'Provide ingredients[] or a valid recipe_id with ingredients' },
        { status: 400 }
      );
    }

    const result = await buildShoppingPreviewForRecipe({
      userId: user?.id ?? null,
      storeId: store_id,
      ingredients,
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      lines: result.lines,
      estimated_total_huf: result.estimated_total_huf,
      priced_lines: result.priced_lines,
      approximate_lines: result.approximate_lines,
      authenticated: !!user,
    });
  } catch (e) {
    console.error('shopping-preview:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
