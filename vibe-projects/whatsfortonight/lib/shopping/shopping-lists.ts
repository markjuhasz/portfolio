import { sql } from '@/lib/db';

export type ShoppingListHeader = {
  id: string;
  user_id: string;
  name: string;
  kind: 'manual' | 'meal_plan';
  meal_plan_id: string | null;
  created_at: string;
  updated_at: string;
};

export async function getOrCreateManualList(userId: string): Promise<string> {
  const found = await sql`
    SELECT id FROM public.shopping_lists
    WHERE user_id = ${userId}::uuid AND kind = 'manual'
    LIMIT 1
  `;
  const row = found[0] as { id: string } | undefined;
  if (row) return row.id;

  const inserted = await sql`
    INSERT INTO public.shopping_lists (user_id, name, kind)
    VALUES (${userId}::uuid, 'Shopping', 'manual')
    RETURNING id
  `;
  return (inserted[0] as { id: string }).id;
}

export async function getOrCreatePlanList(
  userId: string,
  planId: string,
  name: string
): Promise<string> {
  const found = await sql`
    SELECT id FROM public.shopping_lists
    WHERE user_id = ${userId}::uuid AND meal_plan_id = ${planId}::uuid
    LIMIT 1
  `;
  const row = found[0] as { id: string } | undefined;
  if (row) {
    await sql`
      UPDATE public.shopping_lists
      SET name = ${name}, updated_at = NOW()
      WHERE id = ${row.id}::uuid
    `;
    return row.id;
  }

  const inserted = await sql`
    INSERT INTO public.shopping_lists (user_id, name, kind, meal_plan_id)
    VALUES (${userId}::uuid, ${name}, 'meal_plan', ${planId}::uuid)
    RETURNING id
  `;
  return (inserted[0] as { id: string }).id;
}

export type ReplaceListItemRow = {
  item_name: string;
  quantity: number;
  unit: string;
  store_product_ean?: string | null;
  retailer_catalog_product_id?: string | null;
  price_huf_snapshot?: number | null;
  nutriscore_grade_snapshot?: string | null;
  packs_needed?: number | null;
};

/**
 * Replace all rows in a plan (or other) list. When `storeId` is set and a row has a
 * non-empty `store_product_ean`, we persist `store_product_store_id` so list items stay
 * linked to shelf SKUs (migration 028).
 */
export async function replaceListItems(
  userId: string,
  listId: string,
  storeId: string | null,
  rows: ReplaceListItemRow[]
): Promise<void> {
  await sql`
    DELETE FROM public.shopping_list
    WHERE list_id = ${listId}::uuid AND user_id = ${userId}::uuid
  `;

  for (const r of rows) {
    const name = r.item_name.trim();
    if (!name) continue;
    const qty = Number(r.quantity);
    const eanRaw = (r.store_product_ean ?? '').trim();
    const hasSku = eanRaw.length > 0;
    const storeProductStoreId =
      hasSku && storeId && /^[0-9a-f-]{36}$/i.test(storeId) ? storeId : null;
    const storeProductEan = hasSku ? eanRaw : null;
    const catalogId = (r.retailer_catalog_product_id ?? '').trim() || null;
    const priceSnap =
      r.price_huf_snapshot != null && Number.isFinite(Number(r.price_huf_snapshot))
        ? Number(r.price_huf_snapshot)
        : null;
    const grade = (r.nutriscore_grade_snapshot ?? '').trim() || null;
    const packs =
      r.packs_needed != null && Number.isFinite(Number(r.packs_needed))
        ? Number(r.packs_needed)
        : null;

    await sql`
      INSERT INTO public.shopping_list (
        user_id, list_id, item_name, quantity, unit, checked,
        store_product_store_id, store_product_ean, retailer_catalog_product_id,
        price_huf_snapshot, nutriscore_grade_snapshot, packs_needed
      )
      VALUES (
        ${userId}::uuid,
        ${listId}::uuid,
        ${name},
        ${Number.isFinite(qty) && qty > 0 ? qty : 1},
        ${r.unit ?? ''},
        false,
        ${storeProductStoreId}::uuid,
        ${storeProductEan},
        ${catalogId}::uuid,
        ${priceSnap},
        ${grade},
        ${packs}
      )
    `;
  }
}
