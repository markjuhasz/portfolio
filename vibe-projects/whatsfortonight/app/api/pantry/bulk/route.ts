import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';
import { splitBulkText, parsePantryLine } from '@/lib/pantry/bulk-parse';
import { resolveIngredientIdByName } from '@/lib/pantry/resolve-ingredient';
import { resolveHealthScore } from '@/lib/pantry/health-score';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import { pantryMigrationRequiredResponse } from '@/lib/api/pantry-migration-response';
import { zPantryLocation } from '@/lib/pantry/locations';
import { bumpUserPantryVersion } from '@/lib/discover/pantry-version';

const BulkSchema = z.object({
  text: z.string().min(1),
  default_location: zPantryLocation.default('pantry'),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const validation = BulkSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const { text, default_location } = validation.data;
    const segments = splitBulkText(text);
    const created: unknown[] = [];

    for (const seg of segments) {
      const parsed = parsePantryLine(seg);
      if (!parsed.name.trim()) continue;

      const ingId = await resolveIngredientIdByName(parsed.name);
      const health = await resolveHealthScore({
        ingredient_id: ingId,
        store_product_ean: null,
        override: null,
      });

      const rows = await sql`
        INSERT INTO public.pantry_items (
          user_id,
          ingredient_id,
          custom_label,
          location,
          quantity,
          unit,
          health_score,
          updated_at
        )
        VALUES (
          ${user.id}::uuid,
          ${ingId}::uuid,
          ${ingId ? null : parsed.name.trim()},
          ${default_location}::public.pantry_location,
          ${parsed.quantity},
          ${parsed.unit},
          ${health},
          NOW()
        )
        RETURNING *
      `;
      const item = rows[0];
      if (item) created.push(item);
    }

    if (created.length > 0) {
      await bumpUserPantryVersion(user.id);
    }
    return NextResponse.json({ items: created, count: created.length });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry bulk:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
