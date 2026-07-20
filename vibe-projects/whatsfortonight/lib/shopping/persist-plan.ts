import { sql } from '@/lib/db';
import { buildShoppingFromPlan } from '@/lib/shopping/from-plan';
import {
  getOrCreatePlanList,
  replaceListItems,
  type ReplaceListItemRow,
} from '@/lib/shopping/shopping-lists';

function formatPlanListName(weekStart: string | Date): string {
  const d = typeof weekStart === 'string' ? new Date(weekStart) : weekStart;
  if (Number.isNaN(d.getTime())) return 'Meal plan';
  return `Plan · ${d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`;
}

export async function persistShoppingFromPlan(input: {
  userId: string;
  planId: string;
  storeId: string;
}): Promise<
  | { ok: true; list_id: string; item_count: number }
  | { error: string; status: number }
> {
  const planRows = await sql`
    SELECT id, week_start_date
    FROM public.meal_plans
    WHERE id = ${input.planId}::uuid AND user_id = ${input.userId}::uuid
    LIMIT 1
  `;
  const plan = planRows[0] as
    | { id: string; week_start_date: string | Date }
    | undefined;
  if (!plan) {
    return { error: 'Meal plan not found', status: 404 };
  }

  const built = await buildShoppingFromPlan({
    userId: input.userId,
    planId: input.planId,
    storeId: input.storeId,
  });

  if ('error' in built) {
    return { error: built.error, status: built.status };
  }

  const name = formatPlanListName(plan.week_start_date);
  const listId = await getOrCreatePlanList(
    input.userId,
    input.planId,
    name
  );

  const rows: ReplaceListItemRow[] = [];
  for (const lines of Object.values(built.groups)) {
    for (const line of lines) {
      const ean = (line.best_product?.ean ?? '').trim();
      rows.push({
        item_name: line.ingredient_name,
        quantity: line.quantity,
        unit: line.unit ?? '',
        store_product_ean: ean.length > 0 ? ean : null,
        retailer_catalog_product_id: line.retailer_catalog_product_id,
        price_huf_snapshot:
          line.best_product?.price_huf != null
            ? Number(line.best_product.price_huf)
            : null,
        nutriscore_grade_snapshot: line.best_product?.nutriscore_grade ?? null,
        packs_needed:
          line.packs_needed != null && Number.isFinite(line.packs_needed)
            ? line.packs_needed
            : null,
      });
    }
  }

  await replaceListItems(input.userId, listId, input.storeId, rows);

  return { ok: true, list_id: listId, item_count: rows.length };
}
