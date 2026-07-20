import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import { pantryMigrationRequiredResponse } from '@/lib/api/pantry-migration-response';

function urgencyBucket(bestBefore: string): 'overdue' | 'critical' | 'warning' | 'ok' {
  const d = parseISO(bestBefore);
  const now = new Date();
  const diff = differenceInCalendarDays(d, now);
  if (diff < 0) return 'overdue';
  if (diff < 3) return 'critical';
  if (diff < 7) return 'warning';
  return 'ok';
}

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const days = Math.min(90, Math.max(1, parseInt(searchParams.get('days') || '7', 10) || 7));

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
        AND pi.best_before IS NOT NULL
        AND pi.best_before <= CURRENT_DATE + (${days}::integer * INTERVAL '1 day')
      ORDER BY pi.best_before ASC NULLS LAST
    `;

    const items = (rows as Record<string, unknown>[]).map((r) => {
      const bb = r.best_before as string | null;
      return {
        ...r,
        urgency: bb ? urgencyBucket(String(bb).slice(0, 10)) : null,
      };
    });

    return NextResponse.json({ items, count: items.length, days });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry expiring:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
