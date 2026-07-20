import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { createSessionToken } from '@/lib/auth/session-token';
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/auth/constants';

function pgErrorCode(e: unknown): string | undefined {
  if (e && typeof e === 'object' && 'code' in e) {
    return String((e as { code: unknown }).code);
  }
  return undefined;
}

function isDuplicateEmailError(e: unknown): boolean {
  if (pgErrorCode(e) === '23505') return true;
  const msg = e instanceof Error ? e.message : String(e);
  return /unique|duplicate|auth_users_email_lower_idx/i.test(msg);
}

export async function POST(request: NextRequest) {
  try {
    if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
      console.error('AUTH_SECRET is missing or shorter than 32 characters');
      return NextResponse.json(
        {
          error:
            process.env.NODE_ENV === 'development'
              ? 'Server misconfiguration: set AUTH_SECRET (at least 32 characters) in .env.local'
              : 'Could not create account',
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

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters' },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);
    const userId = randomUUID();

    const rows = await sql`
      WITH ins AS (
        INSERT INTO auth.users (id, email, password_hash)
        VALUES (${userId}::uuid, ${email}, ${passwordHash})
        RETURNING id, email
      ),
      _prof AS (
        INSERT INTO public.user_profiles (id, email)
        SELECT id, email FROM ins
        ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, updated_at = NOW()
      )
      SELECT id, email FROM ins
    `;
    const user = rows[0] as { id: string; email: string } | undefined;

    if (!user) {
      return NextResponse.json(
        { error: 'Could not create account' },
        { status: 500 }
      );
    }

    const token = await createSessionToken({
      id: user.id,
      email: user.email,
    });

    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
    return res;
  } catch (e: unknown) {
    if (isDuplicateEmailError(e)) {
      return NextResponse.json(
        { error: 'An account with this email already exists' },
        { status: 409 }
      );
    }
    console.error('signup error', e);
    const devDetail =
      process.env.NODE_ENV === 'development' && e instanceof Error
        ? e.message
        : undefined;
    return NextResponse.json(
      {
        error: 'Could not create account',
        ...(devDetail ? { detail: devDetail } : {}),
      },
      { status: 500 }
    );
  }
}
