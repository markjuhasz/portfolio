import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import { pantryMigrationRequiredResponse } from '@/lib/api/pantry-migration-response';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const prof = await sql`
      SELECT preferences_json FROM public.user_profiles WHERE id = ${user.id}::uuid LIMIT 1
    `;
    const prefs = (prof[0] as { preferences_json: Record<string, unknown> | null } | undefined)
      ?.preferences_json;

    const applied = Boolean(prefs?.pantry_starter_applied_at);
    const dismissed = Boolean(prefs?.pantry_starter_dismissed_at);
    const showBanner = !applied && !dismissed;

    const rows = await sql`
      SELECT i.name AS ingredient_name, psi.default_quantity, psi.default_unit, psi.default_location::text AS default_location
      FROM public.pantry_starter_items psi
      JOIN public.ingredients i ON i.id = psi.ingredient_id
      ORDER BY psi.sort_order ASC
    `;

    const items = (rows || []) as Array<{
      ingredient_name: string;
      default_quantity: number;
      default_unit: string;
      default_location: string;
    }>;

    return NextResponse.json({
      showBanner,
      applied,
      dismissed,
      items,
    });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry starter status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
