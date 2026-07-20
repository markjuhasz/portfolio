import { sql } from '@/lib/db';
import { resolveStoreIdForBarcode } from '@/lib/pantry/resolve-store-product';

export async function resolveHealthScore(input: {
  ingredient_id: string | null;
  store_product_ean: string | null;
  store_product_store_id?: string | null;
  retailer_catalog_product_id?: string | null;
  override?: string | null;
}): Promise<string | null> {
  if (input.override?.trim()) {
    return input.override.trim().toUpperCase().slice(0, 1);
  }
  if (input.store_product_ean) {
    const rows = input.store_product_store_id
      ? await sql`
          SELECT nutriscore_grade
          FROM public.store_products
          WHERE ean = ${input.store_product_ean}
            AND store_id = ${input.store_product_store_id}::uuid
          LIMIT 1
        `
      : await sql`
          SELECT sp.nutriscore_grade
          FROM public.store_products sp
          INNER JOIN public.stores s ON s.id = sp.store_id
          WHERE sp.ean = ${input.store_product_ean}
          ORDER BY CASE WHEN s.slug = 'generic' THEN 0 ELSE 1 END
          LIMIT 1
        `;
    const g = (rows[0] as { nutriscore_grade: string | null } | undefined)?.nutriscore_grade;
    if (g) return g.toUpperCase().slice(0, 1);
  }
  if (input.retailer_catalog_product_id) {
    const nsRows = await sql`
      SELECT nutriscore_grade
      FROM public.retailer_catalog_nutrition
      WHERE retailer_catalog_product_id = ${input.retailer_catalog_product_id}::uuid
      LIMIT 1
    `;
    const computed = (nsRows[0] as { nutriscore_grade: string | null } | undefined)
      ?.nutriscore_grade;
    if (computed?.trim()) {
      return computed.trim().toUpperCase().slice(0, 1);
    }

    const rows = await sql`
      SELECT open_food_facts_barcode
      FROM public.retailer_catalog_off_matching
      WHERE retailer_catalog_product_id = ${input.retailer_catalog_product_id}::uuid
      LIMIT 1
    `;
    const raw = (rows[0] as { open_food_facts_barcode: string | null } | undefined)
      ?.open_food_facts_barcode;
    const ean = raw?.replace(/\D/g, '') || null;
    if (ean && ean.length >= 8) {
      const storeId = await resolveStoreIdForBarcode(ean);
      return resolveHealthScore({
        ingredient_id: null,
        store_product_ean: ean,
        store_product_store_id: storeId,
        retailer_catalog_product_id: undefined,
        override: null,
      });
    }
  }
  if (input.ingredient_id) {
    const rows = await sql`
      SELECT nutriscore_grade FROM public.ingredients WHERE id = ${input.ingredient_id}::uuid LIMIT 1
    `;
    const g = (rows[0] as { nutriscore_grade: string | null } | undefined)?.nutriscore_grade;
    if (g) return g.toUpperCase().slice(0, 1);
  }
  return null;
}
