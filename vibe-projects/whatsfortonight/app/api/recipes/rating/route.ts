import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';

const RatingSchema = z.object({
  recipe_id: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const validation = RatingSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const { recipe_id, rating } = validation.data;

    const rows = await sql`
      INSERT INTO public.recipe_ratings (user_id, recipe_id, rating, updated_at)
      VALUES (${user.id}::uuid, ${recipe_id}::uuid, ${rating}, NOW())
      ON CONFLICT (user_id, recipe_id)
      DO UPDATE SET rating = EXCLUDED.rating, updated_at = NOW()
      RETURNING rating
    `;

    const row = rows[0] as { rating: number } | undefined;
    return NextResponse.json({ rating: row?.rating ?? rating });
  } catch (error) {
    console.error('Error in rating route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const recipe_id = searchParams.get('recipe_id');

    if (!recipe_id) {
      return NextResponse.json(
        { error: 'recipe_id is required' },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT rating FROM public.recipe_ratings
      WHERE user_id = ${user.id}::uuid AND recipe_id = ${recipe_id}::uuid
      LIMIT 1
    `;

    const row = rows[0] as { rating: number } | undefined;
    if (!row) {
      return NextResponse.json({ rating: null });
    }

    return NextResponse.json({ rating: row.rating });
  } catch (error) {
    console.error('Error in rating GET route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
