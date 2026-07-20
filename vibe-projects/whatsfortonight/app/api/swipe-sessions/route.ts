import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';

function generateSessionCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export async function POST() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        {
          error: 'Unauthorized',
          details: 'No user session found. Please log in and try again.',
        },
        { status: 401 }
      );
    }

    let sessionCode: string;
    let attempts = 0;
    do {
      sessionCode = generateSessionCode();
      const dup = await sql`
        SELECT id FROM public.swiping_sessions WHERE session_code = ${sessionCode} LIMIT 1
      `;
      if (!dup.length) break;
      attempts++;
    } while (attempts < 10);

    if (attempts >= 10) {
      return NextResponse.json(
        { error: 'Failed to generate unique session code' },
        { status: 500 }
      );
    }

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    const inserted = await sql`
      INSERT INTO public.swiping_sessions (created_by, session_code, status, expires_at)
      VALUES (${user.id}::uuid, ${sessionCode}, 'active', ${expiresAt.toISOString()}::timestamptz)
      RETURNING *
    `;

    const session = inserted[0] as Record<string, unknown>;

    await sql`
      INSERT INTO public.session_participants (session_id, user_id)
      VALUES (${session.id as string}::uuid, ${user.id}::uuid)
    `;

    return NextResponse.json({ session, session_code: sessionCode });
  } catch (error) {
    console.error('Error in swipe-sessions POST route:', error);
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
    console.error('Error in swipe-sessions GET route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
