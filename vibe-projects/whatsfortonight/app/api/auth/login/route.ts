import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { verifyPassword } from '@/lib/auth/password';
import { createSessionToken } from '@/lib/auth/session-token';
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/auth/constants';

export async function POST(request: NextRequest) {
  try {
    if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
      console.error('AUTH_SECRET is missing or shorter than 32 characters');
      return NextResponse.json(
        {
          error:
            process.env.NODE_ENV === 'development'
              ? 'Server misconfiguration: set AUTH_SECRET (at least 32 characters) in .env.local'
              : 'Could not sign in',
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT id, email, password_hash
      FROM auth.users
      WHERE lower(email) = lower(${email})
      LIMIT 1
    `;
    const row = rows[0] as
      | { id: string; email: string; password_hash: string | null }
      | undefined;

    if (
      !row?.password_hash ||
      !(await verifyPassword(password, row.password_hash))
    ) {
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      );
    }

    const token = await createSessionToken({
      id: row.id,
      email: row.email,
    });

    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
    return res;
  } catch (e) {
    console.error('login error', e);
    return NextResponse.json(
      { error: 'Could not sign in' },
      { status: 500 }
    );
  }
}
