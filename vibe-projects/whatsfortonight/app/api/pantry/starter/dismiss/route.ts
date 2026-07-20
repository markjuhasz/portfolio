import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import { pantryMigrationRequiredResponse } from '@/lib/api/pantry-migration-response';

/** Hide the kitchen basics card without adding items (persisted). */
export async function POST() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const dismissedAt = new Date().toISOString();
    const updated = await sql`
      UPDATE public.user_profiles SET
        preferences_json = COALESCE(preferences_json, '{}'::jsonb)
          || jsonb_build_object('pantry_starter_dismissed_at', ${dismissedAt}::text),
        updated_at = NOW()
      WHERE id = ${user.id}::uuid
      RETURNING id
    `;
    if (!updated.length) {
      await sql`
        INSERT INTO public.user_profiles (id, email, preferences_json, updated_at)
        SELECT u.id, u.email,
          jsonb_build_object('pantry_starter_dismissed_at', ${dismissedAt}::text),
          NOW()
        FROM auth.users u WHERE u.id = ${user.id}::uuid
      `;
    }

    return NextResponse.json({ dismissed_at: dismissedAt });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry starter dismiss:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
