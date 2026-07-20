import type { PantryItem } from '@/lib/types/database';
import type { NormalizedProduct } from '@/lib/schemas/product.schema';
import { normalizedProductFromStoredRaw } from '@/lib/pantry/normalized-from-stored';
import {
  retailerCatalogPantryPayloadFromRow,
  stripRetailerCatalogJoinKeys,
} from '@/lib/pantry/retailer-catalog-payload';

export function pantryItemApiPayload(row: Record<string, unknown>): {
  item: PantryItem;
  normalized_product: NormalizedProduct | null;
  retailer_catalog: ReturnType<typeof retailerCatalogPantryPayloadFromRow>;
} {
  const rawOff = row.store_product_raw_off as Record<string, unknown> | null | undefined;
  const ean = row.store_product_ean as string | null | undefined;
  const normalized_product =
    rawOff && ean
      ? normalizedProductFromStoredRaw(String(ean), rawOff)
      : null;

  const retailer_catalog = retailerCatalogPantryPayloadFromRow(row);
  const stripped = stripRetailerCatalogJoinKeys(row);
  const { store_product_raw_off: _rawOff, ...itemRest } = stripped;

  return {
    item: itemRest as unknown as PantryItem,
    normalized_product,
    retailer_catalog,
  };
}
