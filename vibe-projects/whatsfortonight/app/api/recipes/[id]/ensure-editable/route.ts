import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import {
  isDatabaseRecipeId,
  loadRecipeByCompositeExternalId,
} from '@/lib/recipes/external-id';

type RecipeRow = {
  id: string;
  user_id: string | null;
  title: string;
  description: string | null;
  image_url: string | null;
  source_url: string | null;
  base_servings: number;
  prep_time: number | null;
  cook_time: number | null;
  difficulty: 'easy' | 'medium' | 'hard' | null;
  cuisine: string | null;
  category: string | null;
  recipe_data: Record<string, unknown>;
  source_provider: string | null;
  source_id: string | null;
};

function normalizeDifficulty(value: string | null): RecipeRow['difficulty'] {
  return value === 'easy' || value === 'medium' || value === 'hard' ? value : null;
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: rawId } = await params;
    const id = decodeURIComponent(rawId);

    let sourceRecipe: RecipeRow | null = null;
    let cloneSourceProvider: string = 'user';
    let cloneSourceId: string | null = null;

    if (isDatabaseRecipeId(id)) {
      const rows = await sql`
        SELECT * FROM public.recipes WHERE id = ${id}::uuid LIMIT 1
      `;
      sourceRecipe = (rows[0] as RecipeRow | undefined) ?? null;
      cloneSourceProvider = 'fork';
      cloneSourceId = id;
    } else {
      const external = await loadRecipeByCompositeExternalId(id);
      if (external) {
        sourceRecipe = {
          id: external.id,
          user_id: external.user_id,
          title: external.title,
          description: external.description,
          image_url: external.image_url,
          source_url: external.source_url,
          base_servings: external.base_servings,
          prep_time: external.prep_time,
          cook_time: external.cook_time,
          difficulty: normalizeDifficulty(external.difficulty),
          cuisine: external.cuisine,
          category: external.category,
          recipe_data: external.recipe_data as unknown as Record<string, unknown>,
          source_provider: null,
          source_id: null,
        };
        cloneSourceProvider = 'external-copy';
        cloneSourceId = id;
      }
    }

    if (!sourceRecipe) {
      return NextResponse.json({ error: 'Recipe not found' }, { status: 404 });
    }

    if (sourceRecipe.user_id === user.id && isDatabaseRecipeId(id)) {
      return NextResponse.json({
        recipe_id: id,
        created: false,
      });
    }

    if (cloneSourceId) {
      const existingEditableRows = await sql`
        SELECT id FROM public.recipes
        WHERE user_id = ${user.id}::uuid
          AND source_provider = ${cloneSourceProvider}
          AND source_id = ${cloneSourceId}
        ORDER BY created_at DESC
        LIMIT 1
      `;
      if (existingEditableRows.length > 0) {
        return NextResponse.json({
          recipe_id: (existingEditableRows[0] as { id: string }).id,
          created: false,
        });
      }
    }

    const clonedRows = await sql`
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
        ${sourceRecipe.title},
        ${sourceRecipe.description},
        ${sourceRecipe.image_url},
        ${sourceRecipe.source_url},
        ${sourceRecipe.base_servings},
        ${sourceRecipe.prep_time},
        ${sourceRecipe.cook_time},
        ${sourceRecipe.difficulty},
        ${sourceRecipe.cuisine},
        ${sourceRecipe.category},
        ${JSON.stringify(sourceRecipe.recipe_data)}::jsonb,
        ${cloneSourceProvider},
        ${cloneSourceId}
      )
      RETURNING id
    `;

    const clonedId = (clonedRows[0] as { id: string }).id;

    return NextResponse.json({
      recipe_id: clonedId,
      created: true,
    });
  } catch (error) {
    console.error('POST /api/recipes/[id]/ensure-editable', error);
    return NextResponse.json(
      { error: 'Failed to prepare editable recipe' },
      { status: 500 }
    );
  }
}
