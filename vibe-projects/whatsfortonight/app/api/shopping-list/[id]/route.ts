import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';

const UpdateShoppingListItemSchema = z.object({
  checked: z.boolean().optional(),
  item_name: z.string().min(1).optional(),
  quantity: z.number().optional(),
  unit: z.string().optional(),
  store_product_store_id: z.string().uuid().nullable().optional(),
  store_product_ean: z.string().min(1).nullable().optional(),
  retailer_catalog_product_id: z.string().uuid().nullable().optional(),
  price_huf_snapshot: z.number().nullable().optional(),
  nutriscore_grade_snapshot: z.string().nullable().optional(),
  packs_needed: z.number().nullable().optional(),
  promote_suggested_product: z.boolean().optional(),
});

async function catalogProductName(id: string): Promise<string | null> {
  const rows = await sql`
    SELECT name
    FROM public.retailer_catalog_products
    WHERE id = ${id}::uuid
    LIMIT 1
  `;
  const name = (rows[0] as { name: string } | undefined)?.name;
  return name?.trim() ? name.trim() : null;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const found = await sql`
      SELECT user_id FROM public.shopping_list WHERE id = ${id}::uuid LIMIT 1
    `;
    const item = found[0] as { user_id: string } | undefined;

    if (!item) {
      return NextResponse.json(
        { error: 'Shopping list item not found' },
        { status: 404 }
      );
    }

    if (item.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const validation = UpdateShoppingListItemSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const v = validation.data;
    const existingRows = await sql`
      SELECT * FROM public.shopping_list WHERE id = ${id}::uuid LIMIT 1
    `;
    const existing = existingRows[0] as Record<string, unknown>;

    const has = <K extends keyof typeof v>(key: K) =>
      Object.prototype.hasOwnProperty.call(v, key);

    const nextStoreProductStoreId = has('store_product_store_id')
      ? v.store_product_store_id
      : (existing.store_product_store_id as string | null | undefined);
    const nextStoreProductEan = has('store_product_ean')
      ? v.store_product_ean
      : (existing.store_product_ean as string | null | undefined);
    const nextRetailerCatalogProductId = has('retailer_catalog_product_id')
      ? v.retailer_catalog_product_id
      : (existing.retailer_catalog_product_id as string | null | undefined);
    const nextPriceSnapshot = has('price_huf_snapshot')
      ? v.price_huf_snapshot
      : existing.price_huf_snapshot;
    const nextNutriScoreSnapshot = has('nutriscore_grade_snapshot')
      ? v.nutriscore_grade_snapshot
      : existing.nutriscore_grade_snapshot;
    const nextPacksNeeded = has('packs_needed')
      ? v.packs_needed
      : existing.packs_needed;

    let promotedName: string | null = null;
    if (v.promote_suggested_product) {
      const candidateCatalogId =
        nextRetailerCatalogProductId ?? null;
      if (!candidateCatalogId) {
        return NextResponse.json(
          { error: 'No suggested catalog product to promote' },
          { status: 400 }
        );
      }
      promotedName = await catalogProductName(candidateCatalogId);
      if (!promotedName) {
        return NextResponse.json(
          { error: 'Suggested catalog product not found' },
          { status: 400 }
        );
      }
    }

    const rows = await sql`
      UPDATE public.shopping_list SET
        checked = ${v.checked ?? existing.checked},
        item_name = ${promotedName ?? v.item_name ?? existing.item_name},
        quantity = ${v.quantity ?? existing.quantity},
        unit = ${v.unit ?? existing.unit},
        store_product_store_id = ${nextStoreProductStoreId}::uuid,
        store_product_ean = ${nextStoreProductEan},
        retailer_catalog_product_id = ${nextRetailerCatalogProductId}::uuid,
        price_huf_snapshot = ${nextPriceSnapshot},
        nutriscore_grade_snapshot = ${nextNutriScoreSnapshot},
        packs_needed = ${nextPacksNeeded}
      WHERE id = ${id}::uuid
      RETURNING *
    `;

    return NextResponse.json({ item: rows[0] });
  } catch (error) {
    console.error('Error in shopping list PATCH route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const found = await sql`
      SELECT user_id FROM public.shopping_list WHERE id = ${id}::uuid LIMIT 1
    `;
    const item = found[0] as { user_id: string } | undefined;

    if (!item) {
      return NextResponse.json(
        { error: 'Shopping list item not found' },
        { status: 404 }
      );
    }

    if (item.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await sql`DELETE FROM public.shopping_list WHERE id = ${id}::uuid`;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in shopping list DELETE route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
