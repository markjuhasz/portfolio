import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';

const SwipeSchema = z.object({
  recipe_id: z.string().uuid(),
  action: z.enum(['like', 'dislike']),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: sessionId } = await params;
    const body = await request.json();
    const validation = SwipeSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const { recipe_id, action } = validation.data;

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

    const swipeRows = await sql`
      INSERT INTO public.session_swipes (session_id, user_id, recipe_id, action)
      VALUES (${sessionId}::uuid, ${user.id}::uuid, ${recipe_id}::uuid, ${action})
      ON CONFLICT (session_id, user_id, recipe_id)
      DO UPDATE SET action = EXCLUDED.action
      RETURNING *
    `;

    const swipe = swipeRows[0];

    if (action === 'like') {
      const participants = await sql`
        SELECT user_id FROM public.session_participants
        WHERE session_id = ${sessionId}::uuid
      `;

      const likes = await sql`
        SELECT user_id FROM public.session_swipes
        WHERE session_id = ${sessionId}::uuid
          AND recipe_id = ${recipe_id}::uuid
          AND action = 'like'
      `;

      if (
        participants.length > 0 &&
        participants.length === likes.length
      ) {
        await sql`
          INSERT INTO public.session_matches (session_id, recipe_id)
          VALUES (${sessionId}::uuid, ${recipe_id}::uuid)
          ON CONFLICT (session_id, recipe_id) DO NOTHING
        `;
      }
    }

    return NextResponse.json({ success: true, swipe });
  } catch (error) {
    console.error('Error in swipe route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
