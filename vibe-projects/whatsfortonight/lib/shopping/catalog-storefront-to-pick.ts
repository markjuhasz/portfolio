import type { ShoppingProductPick } from '@/lib/shopping/from-plan';

/** Row shape from GET /api/stores/catalog → storefront.products[]. */
export type CatalogStorefrontProductJson = {
  id: string;
  name: string;
  nutriscore_grade?: string | null;
  price?: string | number | null;
  promo_price?: string | number | null;
};

function priceHufFromRow(row: CatalogStorefrontProductJson): number | null {
  const raw =
    row.promo_price != null && String(row.promo_price) !== ''
      ? row.promo_price
      : row.price;
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function catalogStorefrontRowToShoppingPick(
  row: CatalogStorefrontProductJson
): ShoppingProductPick {
  const g = row.nutriscore_grade?.trim().toLowerCase().slice(0, 1);
  const nutriscore =
    g === 'a' || g === 'b' || g === 'c' || g === 'd' || g === 'e' ? g : null;
  return {
    ean: '',
    name: row.name,
    nutriscore_grade: nutriscore,
    price_huf: priceHufFromRow(row),
    seasonal_score: null,
    availability_confidence: null,
    pack_size: null,
    pack_unit: null,
    retailer_catalog_product_id: row.id,
  };
}
