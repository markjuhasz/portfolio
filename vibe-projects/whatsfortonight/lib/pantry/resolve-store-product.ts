import { sql } from '@/lib/db';

/** Prefer generic / unknown store when the same EAN exists at multiple chains. */
export async function resolveStoreIdForBarcode(
  ean: string | null
): Promise<string | null> {
  if (!ean?.trim()) return null;
  const rows = await sql`
    SELECT sp.store_id
    FROM public.store_products sp
    INNER JOIN public.stores s ON s.id = sp.store_id
    WHERE sp.ean = ${ean.trim()}
    ORDER BY CASE WHEN s.slug = 'generic' THEN 0 ELSE 1 END, s.name ASC
    LIMIT 1
  `;
  const id = (rows[0] as { store_id: string } | undefined)?.store_id;
  return id ? String(id) : null;
}
