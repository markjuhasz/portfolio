import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';

const DecisionSchema = z.object({
  recipe_id: z.string().min(1),
  decision: z.literal('like'),
  title: z.string().optional().nullable(),
  cuisine: z.string().optional().nullable(),
  completed: z.boolean().optional(),
  ingredients: z.array(z.string()).optional(),
});

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

function normalizeName(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const parsed = DecisionSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { recipe_id, cuisine, completed, ingredients } = parsed.data;

    if (isUuid(recipe_id)) {
      const existingLike = await sql`
        SELECT id FROM public.recipe_likes
        WHERE user_id = ${user.id}::uuid AND recipe_id = ${recipe_id}::uuid
        LIMIT 1
      `;
      if (!existingLike.length) {
        await sql`
          INSERT INTO public.recipe_likes (user_id, recipe_id)
          VALUES (${user.id}::uuid, ${recipe_id}::uuid)
        `;
      }
    }

    const existing = await sql`
      SELECT preferences_json FROM public.user_profiles
      WHERE id = ${user.id}::uuid
      LIMIT 1
    `;
    const previous =
      (existing[0] as { preferences_json: Record<string, unknown> | null } | undefined)
        ?.preferences_json ?? {};

    const likedCuisines = new Set(
      Array.isArray(previous.liked_cuisines)
        ? previous.liked_cuisines.filter((value): value is string => typeof value === 'string')
        : []
    );
    const cuisineName = cuisine?.trim();
    if (cuisineName) likedCuisines.add(cuisineName);

    const previousCounts =
      previous.ingredient_counts && typeof previous.ingredient_counts === 'object'
        ? (previous.ingredient_counts as Record<string, number>)
        : {};
    const ingredientCounts: Record<string, number> = { ...previousCounts };

    for (const raw of ingredients ?? []) {
      const name = normalizeName(raw);
      if (!name) continue;
      ingredientCounts[name] = (ingredientCounts[name] ?? 0) + 1;
    }

    const likedIngredients = Object.entries(ingredientCounts)
      .sort(([, left], [, right]) => right - left)
      .map(([name]) => name);
    const completedRecipeIds = new Set(
      Array.isArray(previous.tonight_completed_recipe_ids)
        ? previous.tonight_completed_recipe_ids.filter(
            (value): value is string => typeof value === 'string'
          )
        : []
    );
    if (completed) completedRecipeIds.add(recipe_id);

    const nextPreferences = {
      ...previous,
      liked_cuisines: Array.from(likedCuisines),
      liked_ingredients: likedIngredients,
      ingredient_counts: ingredientCounts,
      tonight_completed_recipe_ids: Array.from(completedRecipeIds).slice(-250),
      tonight_positive_decisions: [
        ...(
          Array.isArray(previous.tonight_positive_decisions)
            ? previous.tonight_positive_decisions
            : []
        ).slice(-19),
        {
          recipe_id,
          title: parsed.data.title ?? null,
          decided_at: new Date().toISOString(),
        },
      ],
    };

    await sql`
      INSERT INTO public.user_profiles (id, preferences_json, updated_at)
      VALUES (${user.id}::uuid, ${JSON.stringify(nextPreferences)}::jsonb, NOW())
      ON CONFLICT (id) DO UPDATE SET
        preferences_json = EXCLUDED.preferences_json,
        updated_at = NOW()
    `;

    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error('tonight-decision POST:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ completedRecipeIds: [] });
    }

    const rows = await sql`
      SELECT preferences_json FROM public.user_profiles
      WHERE id = ${user.id}::uuid
      LIMIT 1
    `;
    const preferences =
      (rows[0] as { preferences_json: Record<string, unknown> | null } | undefined)
        ?.preferences_json ?? {};
    const completedRecipeIds = Array.isArray(preferences.tonight_completed_recipe_ids)
      ? preferences.tonight_completed_recipe_ids.filter(
          (value): value is string => typeof value === 'string'
        )
      : [];

    return NextResponse.json({ completedRecipeIds });
  } catch (error) {
    console.error('tonight-decision GET:', error);
    return NextResponse.json({ completedRecipeIds: [] });
  }
}
