import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { getRecipesForSwiping } from '@/lib/recipes';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: sessionId } = await params;
    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get('limit') || '10', 10);

    const participant = await sql`
      SELECT id FROM public.session_participants
      WHERE session_id = ${sessionId}::uuid AND user_id = ${user.id}::uuid
      LIMIT 1
    `;

    if (!participant.length) {
      return NextResponse.json(
        { error: 'Not a participant in this session' },
        { status: 403 }
      );
    }

    const swipes = await sql`
      SELECT recipe_id FROM public.session_swipes
      WHERE session_id = ${sessionId}::uuid AND user_id = ${user.id}::uuid
    `;

    const excludeRecipeIds = swipes.map(
      (s) => (s as { recipe_id: string }).recipe_id
    );

    const recipes = await getRecipesForSwiping(user.id, excludeRecipeIds, limit);

    return NextResponse.json({ recipes });
  } catch (error) {
    console.error('Error in swipe-sessions recipes route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
