import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { searchProducts } from '@/lib/api/openfoodfacts';
import { getSessionUser } from '@/lib/auth/session';

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const qRaw = (searchParams.get('q') || searchParams.get('ingredient') || '')
      .trim();
    if (qRaw.length < 2) {
      return NextResponse.json({
        products: [] as unknown[],
        source: 'local' as const,
      });
    }

    const storeId = (searchParams.get('store_id') || '').trim();
    const pattern = `%${qRaw}%`;
    let local: Record<string, unknown>[] = [];
    try {
      local = storeId && /^[0-9a-f-]{36}$/i.test(storeId)
        ? await sql`
            SELECT store_id, ean, name, nutriscore_grade, price_huf,
                   seasonal_score, aisle_category, per_100g_nutrition, updated_at
            FROM public.store_products
            WHERE store_id = ${storeId}::uuid
              AND lower(name) LIKE lower(${pattern})
            ORDER BY updated_at DESC
            LIMIT 30
          `
        : await sql`
            SELECT store_id, ean, name, nutriscore_grade, price_huf,
                   seasonal_score, aisle_category, per_100g_nutrition, updated_at
            FROM public.store_products
            WHERE lower(name) LIKE lower(${pattern})
            ORDER BY updated_at DESC
            LIMIT 30
          `;
    } catch {
      /* table may be missing on older DBs */
    }

    const remote = await searchProducts(qRaw);

    return NextResponse.json({
      products: [...local, ...remote],
      local_count: local.length,
      remote_count: remote.length,
      scoped_to_store: Boolean(
        storeId && /^[0-9a-f-]{36}$/i.test(storeId)
      ),
    });
  } catch (e) {
    console.error('products/search:', e);
    return NextResponse.json(
      { error: 'Search failed' },
      { status: 500 }
    );
  }
}
