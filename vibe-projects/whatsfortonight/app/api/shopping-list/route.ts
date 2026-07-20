import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';
import { getOrCreateManualList } from '@/lib/shopping/shopping-lists';

const ShoppingListItemSchema = z.object({
  item_name: z.string().min(1),
  quantity: z.number().default(1),
  unit: z.string().default(''),
  checked: z.boolean().default(false),
  /** When omitted, item is added to the user&apos;s manual list. */
  list_id: z.string().uuid().optional(),
  /** Optional product refs (migration 028): remembers which SKU the user picked. */
  store_product_store_id: z.string().uuid().nullable().optional(),
  store_product_ean: z.string().min(1).nullable().optional(),
  retailer_catalog_product_id: z.string().uuid().nullable().optional(),
  price_huf_snapshot: z.number().nullable().optional(),
  nutriscore_grade_snapshot: z.string().nullable().optional(),
  packs_needed: z.number().nullable().optional(),
});

const PurgeShoppingListSchema = z.object({
  scope: z.enum(['all', 'checked_only']),
  list_id: z.string().uuid().nullable().optional(),
});

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await getOrCreateManualList(user.id);

    const lists = await sql`
      SELECT * FROM public.shopping_lists
      WHERE user_id = ${user.id}::uuid
      ORDER BY
        CASE WHEN kind = 'manual' THEN 0 ELSE 1 END,
        updated_at DESC
    `;

    const items = await sql`
      SELECT
        sl.*,
        lst.name AS list_name,
        lst.kind AS list_kind,
        lst.meal_plan_id AS list_meal_plan_id,
        rcp.name AS suggested_product_name,
        sp.name AS matched_product_name
      FROM public.shopping_list sl
      INNER JOIN public.shopping_lists lst ON lst.id = sl.list_id
      LEFT JOIN public.retailer_catalog_products rcp
        ON rcp.id = sl.retailer_catalog_product_id
      LEFT JOIN public.store_products sp
        ON sp.store_id = sl.store_product_store_id
        AND sp.ean = sl.store_product_ean
      WHERE sl.user_id = ${user.id}::uuid
      ORDER BY sl.checked ASC, sl.added_at DESC
    `;

    return NextResponse.json({
      lists: lists || [],
      items: items || [],
    });
  } catch (error) {
    console.error('Error in shopping list GET route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const validation = ShoppingListItemSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const {
      item_name,
      quantity,
      unit,
      checked,
      list_id: bodyListId,
      store_product_store_id = null,
      store_product_ean = null,
      retailer_catalog_product_id = null,
      price_huf_snapshot = null,
      nutriscore_grade_snapshot = null,
      packs_needed = null,
    } = validation.data;

    let listId: string;
    if (bodyListId) {
      const allowed = await sql`
        SELECT id, kind FROM public.shopping_lists
        WHERE id = ${bodyListId}::uuid AND user_id = ${user.id}::uuid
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

    const rows = await sql`
      INSERT INTO public.shopping_list (
        user_id, list_id, item_name, quantity, unit, checked,
        store_product_store_id, store_product_ean, retailer_catalog_product_id,
        price_huf_snapshot, nutriscore_grade_snapshot, packs_needed
      )
      VALUES (
        ${user.id}::uuid, ${listId}::uuid, ${item_name}, ${quantity}, ${unit}, ${checked ?? false},
        ${store_product_store_id}::uuid,
        ${store_product_ean},
        ${retailer_catalog_product_id}::uuid,
        ${price_huf_snapshot},
        ${nutriscore_grade_snapshot},
        ${packs_needed}
      )
      RETURNING *
    `;

    return NextResponse.json({ item: rows[0] });
  } catch (error) {
    console.error('Error in shopping list POST route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const { searchParams } = new URL(request.url);
    const candidate = body && typeof body === 'object' && Object.keys(body).length > 0
      ? body
      : {
          scope: searchParams.get('scope') ?? undefined,
          list_id: searchParams.get('list_id') ?? undefined,
        };
    const parsed = PurgeShoppingListSchema.safeParse(candidate);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { scope, list_id: listId } = parsed.data;
    if (listId) {
      const allowed = await sql`
        SELECT id FROM public.shopping_lists
        WHERE id = ${listId}::uuid AND user_id = ${user.id}::uuid
        LIMIT 1
      `;
      if (!allowed[0]) {
        return NextResponse.json({ error: 'List not found' }, { status: 404 });
      }
    }

    const rows = await sql`
      DELETE FROM public.shopping_list
      WHERE user_id = ${user.id}::uuid
        AND (${listId}::uuid IS NULL OR list_id = ${listId}::uuid)
        AND (${scope}::text <> 'checked_only' OR checked = true)
      RETURNING id
    `;

    return NextResponse.json({ deleted: rows.length });
  } catch (error) {
    console.error('Error in shopping list DELETE route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
