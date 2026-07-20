import { sql } from '@/lib/db';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';

/**
 * Lower-cased pantry + shelf item names for the user (same union as matchRecipesToFridge).
 */
export async function getPantryAndShelfNamesLower(
  userId: string
): Promise<Set<string>> {
  let pantryRows: { item_name: string | null }[] = [];
  try {
    pantryRows = (await sql`
    SELECT
      COALESCE(i.name, pi.custom_label, sp.name) AS item_name
    FROM public.pantry_items pi
    LEFT JOIN public.ingredients i ON i.id = pi.ingredient_id
    LEFT JOIN public.store_products sp
      ON sp.store_id = pi.store_product_store_id
      AND sp.ean = pi.store_product_ean
    WHERE pi.user_id = ${userId}::uuid
  `) as { item_name: string | null }[];
  } catch (e) {
    if (!isPostgresUndefinedTable(e)) throw e;
  }

  const shelfItems = await sql`
    SELECT item_name FROM public.shelf_items WHERE user_id = ${userId}::uuid
  `;

  const availableItems = new Set<string>();

  pantryRows.forEach((row) => {
    const item = row as { item_name: string | null };
    if (item.item_name?.trim()) {
      availableItems.add(item.item_name.toLowerCase().trim());
    }
  });

  shelfItems.forEach((row) => {
    const item = row as { item_name: string };
    availableItems.add(item.item_name.toLowerCase().trim());
  });

  return availableItems;
}
