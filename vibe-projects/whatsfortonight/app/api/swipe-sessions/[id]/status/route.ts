import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: sessionId } = await params;

    const sessRows = await sql`
      SELECT * FROM public.swiping_sessions WHERE id = ${sessionId}::uuid LIMIT 1
    `;
    const session = sessRows[0] as { created_by: string } | undefined;

    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    const participant = await sql`
      SELECT id FROM public.session_participants
      WHERE session_id = ${sessionId}::uuid AND user_id = ${user.id}::uuid
      LIMIT 1
    `;

    if (!participant.length && session.created_by !== user.id) {
      return NextResponse.json(
        { error: 'Not a participant in this session' },
        { status: 403 }
      );
    }

    const participants = await sql`
      SELECT user_id, joined_at FROM public.session_participants
      WHERE session_id = ${sessionId}::uuid
    `;

    const matches = await sql`
      SELECT recipe_id, matched_at FROM public.session_matches
      WHERE session_id = ${sessionId}::uuid
      ORDER BY matched_at DESC
    `;

    const matchRecipeIds = matches.map(
      (m) => (m as { recipe_id: string }).recipe_id
    );

    let matchRecipes: Record<string, unknown>[] = [];
    if (matchRecipeIds.length > 0) {
      matchRecipes = await sql`
        SELECT id, title, image_url, prep_time, cook_time FROM public.recipes
        WHERE id = ANY(${matchRecipeIds}::uuid[])
      `;
    }

    return NextResponse.json({
      session: sessRows[0],
      participants: participants || [],
      matches:
        matches?.map((row) => {
          const match = row as { recipe_id: string; matched_at: string };
          const recipe = matchRecipes.find(
            (r) => (r as { id: string }).id === match.recipe_id
          );
          return {
            ...match,
            recipe,
          };
        }) || [],
    });
  } catch (error) {
    console.error('Error in swipe-sessions status route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
