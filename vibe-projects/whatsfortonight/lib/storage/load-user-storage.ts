import { sql } from '@/lib/db';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import type { StorageLine } from '@/lib/storage/recipe-storage-gaps';

/** Pantry + shelf lines for `computeRecipeStorageGaps` (same sources as storage-match API). */
export async function loadUserStorageLines(userId: string): Promise<StorageLine[]> {
  const storage: StorageLine[] = [];

  try {
    const pantryRows = (await sql`
      SELECT
        COALESCE(i.name, pi.custom_label, sp.name) AS item_name,
        pi.quantity,
        pi.unit
      FROM public.pantry_items pi
      LEFT JOIN public.ingredients i ON i.id = pi.ingredient_id
      LEFT JOIN public.store_products sp
        ON sp.store_id = pi.store_product_store_id
        AND sp.ean = pi.store_product_ean
      WHERE pi.user_id = ${userId}::uuid
    `) as { item_name: string | null; quantity: string | number; unit: string }[];

    for (const row of pantryRows) {
      const label = row.item_name?.trim();
      if (!label) continue;
      const q = Number(row.quantity);
      storage.push({
        label,
        quantity: Number.isFinite(q) ? q : 0,
        unit: row.unit ?? '',
        source: 'pantry',
      });
    }
  } catch (e) {
    if (!isPostgresUndefinedTable(e)) throw e;
  }

  try {
    const shelfRows = (await sql`
      SELECT item_name, quantity, unit
      FROM public.shelf_items
      WHERE user_id = ${userId}::uuid
    `) as { item_name: string; quantity: string | number; unit: string }[];

    for (const row of shelfRows) {
      const label = row.item_name?.trim();
      if (!label) continue;
      const q = Number(row.quantity);
      storage.push({
        label,
        quantity: Number.isFinite(q) ? q : 0,
        unit: row.unit ?? '',
        source: 'shelf',
      });
    }
  } catch (e) {
    if (!isPostgresUndefinedTable(e)) throw e;
  }

  return storage;
}
