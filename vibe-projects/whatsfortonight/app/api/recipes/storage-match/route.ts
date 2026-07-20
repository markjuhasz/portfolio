import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import { computeRecipeStorageGaps } from '@/lib/storage/recipe-storage-gaps';
import { loadUserStorageLines } from '@/lib/storage/load-user-storage';
import { loadStorageMatchRejectedIngredientIds } from '@/lib/storage/storage-match-rejections';
import type { Ingredient } from '@/lib/types/recipe';

const BodySchema = z.object({
  ingredients: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      quantity: z.number(),
      unit: z.string(),
    })
  ),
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

    const { ingredients } = parsed.data;

    const asIngredients: Ingredient[] = ingredients.map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      notes: null,
      group: null,
    }));

    if (!user) {
      const rows = computeRecipeStorageGaps(asIngredients, []);
      return NextResponse.json({
        authenticated: false,
        ingredients: rows,
      });
    }

    const storage = await loadUserStorageLines(user.id);
    const rejectedIds = await loadStorageMatchRejectedIngredientIds(user.id);

    const rows = computeRecipeStorageGaps(asIngredients, storage, {
      forceUnmatchedIngredientIds: rejectedIds,
    });

    return NextResponse.json({
      authenticated: true,
      ingredients: rows,
    });
  } catch (error) {
    console.error('storage-match POST:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
