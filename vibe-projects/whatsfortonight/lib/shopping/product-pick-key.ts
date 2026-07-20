import type { ShoppingProductPick } from '@/lib/shopping/from-plan';

/** Stable key for radio / bridge state (EAN or catalog-only sentinel). */
export function productPickKey(c: ShoppingProductPick): string {
  if (c.off_shop && (c.off_shop_ingredient_id ?? '').trim()) {
    return `__offshop__:${(c.off_shop_ingredient_id ?? '').trim()}`;
  }
  const sk = (c.storage_line_key ?? '').trim();
  if (sk) return sk;
  const e = (c.ean ?? '').trim();
  if (e) return e;
  const cid = (c.retailer_catalog_product_id ?? '').trim();
  if (cid) return `__cat__:${cid}`;
  return `__name__:${(c.name ?? '').trim().toLowerCase()}`;
}

/** Dedupes by `productPickKey`, preserving first-seen order across groups. */
export function mergeShoppingPicksByKey(...groups: ShoppingProductPick[][]): ShoppingProductPick[] {
  const m = new Map<string, ShoppingProductPick>();
  for (const g of groups) {
    for (const p of g) {
      const k = productPickKey(p);
      if (!m.has(k)) m.set(k, p);
    }
  }
  return Array.from(m.values());
}
