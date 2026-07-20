import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';

const RecipeUpdateSchema = z.object({
  title: z.string().min(1, 'Title is required').optional(),
  description: z.string().optional(),
  image_url: z.string().nullable().optional(),
  base_servings: z.number().int().positive().optional(),
  prep_time: z.number().int().positive().nullable().optional(),
  cook_time: z.number().int().positive().nullable().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable().optional(),
  cuisine: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  recipe_data: z
    .object({
      ingredients: z.array(z.unknown()).optional(),
      instructions: z.unknown().optional(),
      nutrition: z.unknown().optional(),
    })
    .optional(),
  source_url: z.string().nullable().optional(),
});

type RecipeRow = {
  user_id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  base_servings: number;
  prep_time: number | null;
  cook_time: number | null;
  difficulty: string | null;
  cuisine: string | null;
  category: string | null;
  recipe_data: Record<string, unknown>;
  source_url: string | null;
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const rows = await sql`
      SELECT * FROM public.recipes WHERE id = ${id}::uuid LIMIT 1
    `;
    if (!rows.length) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json({ recipe: rows[0] });
  } catch (e) {
    console.error('GET /api/recipes/[id]', e);
    return NextResponse.json(
      { error: 'Failed to load recipe' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const existingRows = await sql`
      SELECT * FROM public.recipes WHERE id = ${id}::uuid LIMIT 1
    `;
    const existing = existingRows[0] as RecipeRow | undefined;
    if (!existing) {
      return NextResponse.json({ error: 'Recipe not found' }, { status: 404 });
    }

    // Temporary admin-style behavior: any signed-in user can edit recipes.

    const body = await request.json();
    const v = RecipeUpdateSchema.parse(body);

    let mergedRecipeData = existing.recipe_data;
    if (v.recipe_data) {
      const rd = existing.recipe_data;
      const patch = v.recipe_data as Record<string, unknown>;
      mergedRecipeData = {
        ...rd,
        ...patch,
        instructions: patch.instructions
          ? {
              ...(rd.instructions as object),
              ...(patch.instructions as object),
            }
          : rd.instructions,
      };
    }

    const title = v.title ?? existing.title;
    const description =
      v.description !== undefined ? v.description : existing.description;
    const image_url =
      v.image_url !== undefined ? v.image_url : existing.image_url;
    const base_servings = v.base_servings ?? existing.base_servings;
    const prep_time = v.prep_time !== undefined ? v.prep_time : existing.prep_time;
    const cook_time = v.cook_time !== undefined ? v.cook_time : existing.cook_time;
    const difficulty =
      v.difficulty !== undefined ? v.difficulty : existing.difficulty;
    const cuisine = v.cuisine !== undefined ? v.cuisine : existing.cuisine;
    const category = v.category !== undefined ? v.category : existing.category;
    const source_url =
      v.source_url !== undefined ? v.source_url : existing.source_url;

    const rows = await sql`
      UPDATE public.recipes SET
        title = ${title},
        description = ${description},
        image_url = ${image_url},
        base_servings = ${base_servings},
        prep_time = ${prep_time},
        cook_time = ${cook_time},
        difficulty = ${difficulty},
        cuisine = ${cuisine},
        category = ${category},
        recipe_data = ${JSON.stringify(mergedRecipeData)}::jsonb,
        source_url = ${source_url},
        updated_at = NOW()
      WHERE id = ${id}::uuid
      RETURNING *
    `;

    return NextResponse.json({ recipe: rows[0] });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: error.flatten() },
        { status: 400 }
      );
    }
    console.error('PATCH /api/recipes/[id]', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const existingRows = await sql`
      SELECT user_id FROM public.recipes WHERE id = ${id}::uuid LIMIT 1
    `;
    const existing = existingRows[0] as { user_id: string | null } | undefined;
    if (!existing) {
      return NextResponse.json({ error: 'Recipe not found' }, { status: 404 });
    }

    // Temporary admin-style behavior: any signed-in user can delete recipes.

    await sql`
      DELETE FROM public.recipes
      WHERE id = ${id}::uuid
    `;

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/recipes/[id]', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
