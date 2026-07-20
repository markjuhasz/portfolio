import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { updateUserPreferences } from '@/lib/preferences';

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { recipe_id } = body;

    if (!recipe_id) {
      return NextResponse.json(
        { error: 'recipe_id is required' },
        { status: 400 }
      );
    }

    const existing = await sql`
      SELECT id FROM public.recipe_likes
      WHERE user_id = ${user.id}::uuid AND recipe_id = ${recipe_id}::uuid
      LIMIT 1
    `;

    if (existing.length) {
      const row = existing[0] as { id: string };
      await sql`DELETE FROM public.recipe_likes WHERE id = ${row.id}::uuid`;
      await updateUserPreferences(user.id);
      return NextResponse.json({ liked: false });
    }

    await sql`
      INSERT INTO public.recipe_likes (user_id, recipe_id)
      VALUES (${user.id}::uuid, ${recipe_id}::uuid)
    `;
    await updateUserPreferences(user.id);
    return NextResponse.json({ liked: true });
  } catch (error) {
    console.error('Error in like route:', error);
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
      SELECT id FROM public.recipe_likes
      WHERE user_id = ${user.id}::uuid AND recipe_id = ${recipe_id}::uuid
      LIMIT 1
    `;

    return NextResponse.json({ liked: rows.length > 0 });
  } catch (error) {
    console.error('Error in like GET route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
