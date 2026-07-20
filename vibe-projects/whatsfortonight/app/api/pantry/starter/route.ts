import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { resolveHealthScore } from '@/lib/pantry/health-score';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import { pantryMigrationRequiredResponse } from '@/lib/api/pantry-migration-response';
import { bumpUserPantryVersion } from '@/lib/discover/pantry-version';

export async function POST() {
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
    if (prefs?.pantry_starter_applied_at) {
      return NextResponse.json({
        skipped: true,
        message: 'Starter kit was already applied',
      });
    }

    const starters = await sql`
      SELECT psi.*, i.name AS ingredient_name
      FROM public.pantry_starter_items psi
      JOIN public.ingredients i ON i.id = psi.ingredient_id
      ORDER BY psi.sort_order ASC
    `;

    const created: unknown[] = [];
    for (const row of starters as Array<{
      ingredient_id: string;
      default_quantity: number;
      default_unit: string;
      default_location: string;
    }>) {
      const health = await resolveHealthScore({
        ingredient_id: row.ingredient_id,
        store_product_ean: null,
        override: null,
      });
      const ins = await sql`
        INSERT INTO public.pantry_items (
          user_id,
          ingredient_id,
          custom_label,
          location,
          quantity,
          unit,
          health_score,
          notes,
          updated_at
        )
        VALUES (
          ${user.id}::uuid,
          ${row.ingredient_id}::uuid,
          NULL,
          ${row.default_location}::public.pantry_location,
          ${row.default_quantity},
          ${row.default_unit},
          ${health},
          'Kitchen starter pack',
          NOW()
        )
        RETURNING *
      `;
      if (ins[0]) created.push(ins[0]);
    }

    const appliedAt = new Date().toISOString();
    const updated = await sql`
      UPDATE public.user_profiles SET
        preferences_json = COALESCE(preferences_json, '{}'::jsonb)
          || jsonb_build_object('pantry_starter_applied_at', ${appliedAt}::text),
        updated_at = NOW()
      WHERE id = ${user.id}::uuid
      RETURNING id
    `;
    if (!updated.length) {
      await sql`
        INSERT INTO public.user_profiles (id, email, preferences_json, updated_at)
        SELECT u.id, u.email,
          jsonb_build_object('pantry_starter_applied_at', ${appliedAt}::text),
          NOW()
        FROM auth.users u WHERE u.id = ${user.id}::uuid
      `;
    }
    if (created.length > 0) {
      await bumpUserPantryVersion(user.id);
    }

    return NextResponse.json({
      skipped: false,
      applied_at: appliedAt,
      count: created.length,
      items: created,
    });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry starter:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
