import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        {
          error:
            'You must be logged in to join a session. Please log in and try again.',
        },
        { status: 401 }
      );
    }

    const { code } = await params;
    const upperCode = code.trim().toUpperCase();

    if (upperCode.length !== 6) {
      return NextResponse.json(
        { error: 'Invalid session code. Please enter a 6-character code.' },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT * FROM public.swiping_sessions
      WHERE session_code = ${upperCode}
      LIMIT 1
    `;

    if (!rows.length) {
      return NextResponse.json(
        { error: 'Session not found. Please check the code and try again.' },
        { status: 404 }
      );
    }

    const session = rows[0] as {
      status: string;
      expires_at: string;
    };

    if (session.status !== 'active') {
      return NextResponse.json(
        { error: 'This session is no longer active.' },
        { status: 400 }
      );
    }

    if (new Date(session.expires_at) < new Date()) {
      return NextResponse.json(
        { error: 'This session has expired.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ session: rows[0] });
  } catch (error) {
    console.error('Error in swipe-sessions by-code route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
