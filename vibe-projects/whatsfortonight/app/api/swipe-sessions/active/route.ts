import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const sessions = await sql`
      SELECT id, session_code, status, created_at, expires_at, created_by
      FROM public.swiping_sessions
      WHERE status = 'active' AND expires_at > NOW()
      ORDER BY created_at DESC
    `;

    const userSessions: typeof sessions = [];
    for (const session of sessions || []) {
      const s = session as { id: string; created_by: string };
      if (s.created_by === user.id) {
        userSessions.push(session);
      } else {
        const part = await sql`
          SELECT id FROM public.session_participants
          WHERE session_id = ${s.id}::uuid AND user_id = ${user.id}::uuid
          LIMIT 1
        `;
        if (part.length) userSessions.push(session);
      }
    }

    return NextResponse.json({ sessions: userSessions });
  } catch (error) {
    console.error('Error in swipe-sessions active route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
