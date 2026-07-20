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

    const rows = await sql`
      SELECT
        pi.*,
        i.name AS ingredient_name,
        i.category AS ingredient_category,
        sp.name AS store_product_name
      FROM public.pantry_items pi
      LEFT JOIN public.ingredients i ON i.id = pi.ingredient_id
      LEFT JOIN public.store_products sp
        ON sp.store_id = pi.store_product_store_id
        AND sp.ean = pi.store_product_ean
      WHERE pi.user_id = ${user.id}::uuid
      ORDER BY
        COALESCE(i.category, 'uncategorized'),
        pi.best_before ASC NULLS LAST
    `;

    const groups: Record<string, unknown[]> = {};
    for (const r of rows as Record<string, unknown>[]) {
      const cat = (r.ingredient_category as string) || 'uncategorized';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(r);
    }

    return NextResponse.json({ groups });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry by-category:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
