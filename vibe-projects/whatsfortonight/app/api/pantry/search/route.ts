import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import { pantryMigrationRequiredResponse } from '@/lib/api/pantry-migration-response';

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    if (q.length < 1) {
      return NextResponse.json({ ingredients: [], products: [] });
    }

    const like = `%${q}%`;
    const digits = q.replace(/\D/g, '');

    const ingredients = await sql`
      SELECT id, name, category, nutriscore_grade
      FROM public.ingredients
      WHERE lower(name) LIKE lower(${like})
      ORDER BY length(name) ASC
      LIMIT 15
    `;

    const products = digits
      ? await sql`
          SELECT store_id, ean, name, nutriscore_grade
          FROM public.store_products
          WHERE lower(name) LIKE lower(${like})
             OR ean = ${digits}
          ORDER BY length(name) ASC
          LIMIT 15
        `
      : await sql`
          SELECT store_id, ean, name, nutriscore_grade
          FROM public.store_products
          WHERE lower(name) LIKE lower(${like})
          ORDER BY length(name) ASC
          LIMIT 15
        `;

    return NextResponse.json({
      ingredients: ingredients || [],
      products: products || [],
    });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry search:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
