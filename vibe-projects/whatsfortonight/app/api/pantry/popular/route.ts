import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';

export type PopularIngredientRow = { name: string; count: number };

export async function GET() {
  try {
    const user = await getSessionUser();

    if (user) {
      try {
        const mine = (await sql`
          SELECT name, COUNT(*)::int AS cnt
          FROM (
            SELECT COALESCE(NULLIF(trim(i.name), ''), NULLIF(trim(pi.custom_label), '')) AS name
            FROM public.pantry_items pi
            LEFT JOIN public.ingredients i ON i.id = pi.ingredient_id
            WHERE pi.user_id = ${user.id}::uuid
          ) t
          WHERE name IS NOT NULL AND name <> ''
          GROUP BY name
          ORDER BY cnt DESC
          LIMIT 12
        `) as { name: string; cnt: number }[];

        if (mine.length > 0) {
          return NextResponse.json({
            source: 'your_pantry' as const,
            items: mine.map((r) => ({ name: r.name, count: r.cnt })),
          });
        }
      } catch (e) {
        if (!isPostgresUndefinedTable(e)) throw e;
      }
    }

    try {
      const global = (await sql`
        SELECT trim(i.name) AS name, COUNT(pi.id)::int AS cnt
        FROM public.ingredients i
        INNER JOIN public.pantry_items pi ON pi.ingredient_id = i.id
        GROUP BY trim(i.name)
        HAVING trim(i.name) <> ''
        ORDER BY cnt DESC NULLS LAST, name ASC
        LIMIT 12
      `) as { name: string; cnt: number }[];

      return NextResponse.json({
        source: 'community' as const,
        items: global.map((r) => ({ name: r.name, count: r.cnt })),
      });
    } catch (e) {
      if (isPostgresUndefinedTable(e)) {
        return NextResponse.json({ source: 'none' as const, items: [] as PopularIngredientRow[] });
      }
      throw e;
    }
  } catch (e) {
    console.error('pantry/popular:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
