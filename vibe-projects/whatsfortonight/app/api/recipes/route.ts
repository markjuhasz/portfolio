import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(
      parseInt(searchParams.get('limit') || '500', 10) || 500,
      2000
    );
    const recipes = await sql`
      SELECT * FROM public.recipes
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    return NextResponse.json({ recipes });
  } catch (e) {
    console.error('GET /api/recipes', e);
    return NextResponse.json(
      { error: 'Failed to load recipes' },
      { status: 500 }
    );
  }
}

const CreateRecipeSchema = z.object({
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  source_url: z.string().nullable().optional(),
  base_servings: z.number().int().positive(),
  prep_time: z.number().int().positive().nullable().optional(),
  cook_time: z.number().int().positive().nullable().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable().optional(),
  cuisine: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  recipe_data: z.any(),
  source_provider: z.string().nullable().optional(),
  source_id: z.string().nullable().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = CreateRecipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const recipeDataJson = JSON.stringify(d.recipe_data);

    const rows = await sql`
      INSERT INTO public.recipes (
        user_id,
        title,
        description,
        image_url,
        source_url,
        base_servings,
        prep_time,
        cook_time,
        difficulty,
        cuisine,
        category,
        recipe_data,
        source_provider,
        source_id
      )
      VALUES (
        ${user.id}::uuid,
        ${d.title},
        ${d.description ?? null},
        ${d.image_url ?? null},
        ${d.source_url ?? null},
        ${d.base_servings},
        ${d.prep_time ?? null},
        ${d.cook_time ?? null},
        ${d.difficulty ?? null},
        ${d.cuisine ?? null},
        ${d.category ?? null},
        ${recipeDataJson}::jsonb,
        ${d.source_provider ?? 'user'},
        ${d.source_id ?? null}
      )
      RETURNING *
    `;

    const recipe = rows[0];
    return NextResponse.json({ recipe });
  } catch (e) {
    console.error('POST /api/recipes', e);
    return NextResponse.json(
      { error: 'Failed to create recipe' },
      { status: 500 }
    );
  }
}
