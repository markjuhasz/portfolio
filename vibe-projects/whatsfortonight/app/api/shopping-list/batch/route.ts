/**
 * Batch-add rows to a shopping list in one round trip.
 * Accepts the same item shape as POST /api/shopping-list (with optional product refs).
 *
 * Body: { list_id?: uuid; items: ShoppingListItemSchema[] }
 *  - When `list_id` is omitted, items go into the user's manual list.
 *  - Uses `INSERT ... SELECT * FROM unnest(...)` so every row is inserted in one statement.
 */

import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';
import { getOrCreateManualList } from '@/lib/shopping/shopping-lists';

const BatchItemSchema = z.object({
  item_name: z.string().min(1),
  quantity: z.number().default(1),
  unit: z.string().default(''),
  checked: z.boolean().default(false),
  store_product_store_id: z.string().uuid().nullable().optional(),
  store_product_ean: z.string().min(1).nullable().optional(),
  retailer_catalog_product_id: z.string().uuid().nullable().optional(),
  price_huf_snapshot: z.number().nullable().optional(),
  nutriscore_grade_snapshot: z.string().nullable().optional(),
  packs_needed: z.number().nullable().optional(),
});

const BatchSchema = z.object({
  list_id: z.string().uuid().optional(),
  items: z.array(BatchItemSchema).min(1).max(200),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = BatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: parsed.error.issues },
        { status: 400 }
      );
    }

    let listId: string;
    if (parsed.data.list_id) {
      const allowed = await sql`
        SELECT id, kind FROM public.shopping_lists
        WHERE id = ${parsed.data.list_id}::uuid AND user_id = ${user.id}::uuid
        LIMIT 1
      `;
      const row = allowed[0] as { id: string; kind: string } | undefined;
      if (!row) {
        return NextResponse.json({ error: 'List not found' }, { status: 404 });
      }
      if (row.kind !== 'manual') {
        return NextResponse.json(
          { error: 'Items can only be added to your manual shopping list' },
          { status: 400 }
        );
      }
      listId = row.id;
    } else {
      listId = await getOrCreateManualList(user.id);
    }

    const items = parsed.data.items;
    const itemNames = items.map((i) => i.item_name);
    const quantities = items.map((i) => i.quantity ?? 1);
    const units = items.map((i) => i.unit ?? '');
    const checkeds = items.map((i) => i.checked ?? false);
    const storeIds = items.map((i) => i.store_product_store_id ?? null);
    const eans = items.map((i) => i.store_product_ean ?? null);
    const catalogIds = items.map((i) => i.retailer_catalog_product_id ?? null);
    const prices = items.map((i) =>
      i.price_huf_snapshot == null ? null : Number(i.price_huf_snapshot)
    );
    const grades = items.map((i) => i.nutriscore_grade_snapshot ?? null);
    const packs = items.map((i) =>
      i.packs_needed == null ? null : Number(i.packs_needed)
    );

    const rows = await sql`
      INSERT INTO public.shopping_list (
        user_id, list_id, item_name, quantity, unit, checked,
        store_product_store_id, store_product_ean, retailer_catalog_product_id,
        price_huf_snapshot, nutriscore_grade_snapshot, packs_needed
      )
      SELECT
        ${user.id}::uuid,
        ${listId}::uuid,
        t.item_name,
        t.quantity,
        t.unit,
        t.checked,
        t.store_id::uuid,
        t.ean,
        t.catalog_id::uuid,
        t.price,
        t.grade,
        t.packs
      FROM unnest(
        ${itemNames}::text[],
        ${quantities}::numeric[],
        ${units}::text[],
        ${checkeds}::boolean[],
        ${storeIds}::text[],
        ${eans}::text[],
        ${catalogIds}::text[],
        ${prices}::numeric[],
        ${grades}::text[],
        ${packs}::numeric[]
      ) AS t(item_name, quantity, unit, checked, store_id, ean, catalog_id, price, grade, packs)
      RETURNING *
    `;

    return NextResponse.json({ items: rows, list_id: listId });
  } catch (error) {
    console.error('Error in shopping list batch POST route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
