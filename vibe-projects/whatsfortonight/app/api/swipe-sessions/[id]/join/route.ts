import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';

export async function POST(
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
    const session = sessRows[0] as
      | { status: string; expires_at: string }
      | undefined;

    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (session.status !== 'active') {
      return NextResponse.json(
        { error: 'Session is not active' },
        { status: 400 }
      );
    }

    if (new Date(session.expires_at) < new Date()) {
      return NextResponse.json(
        { error: 'Session has expired' },
        { status: 400 }
      );
    }

    const existing = await sql`
      SELECT id FROM public.session_participants
      WHERE session_id = ${sessionId}::uuid AND user_id = ${user.id}::uuid
      LIMIT 1
    `;

    if (existing.length) {
      return NextResponse.json({ success: true, already_joined: true });
    }

    await sql`
      INSERT INTO public.session_participants (session_id, user_id)
      VALUES (${sessionId}::uuid, ${user.id}::uuid)
    `;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in swipe-sessions join route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
