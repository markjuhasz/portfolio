import type { ShoppingProductPick } from '@/lib/shopping/from-plan';

export type StorageInventoryItemJson = {
  label: string;
  quantity: number;
  unit: string;
  source: 'pantry' | 'shelf';
};

export function storageInventoryItemToPick(
  line: StorageInventoryItemJson,
  index: number
): ShoppingProductPick {
  const u = (line.unit ?? '').trim();
  const qty = Number(line.quantity);
  const src = line.source === 'pantry' ? 'Pantry' : 'Shelf';
  const name = `${line.label} · ${Number.isFinite(qty) ? qty : line.quantity}${u ? ` ${u}` : ''} · ${src}`;
  const keyPart = `${index}:${line.source}:${line.label}`.toLowerCase().slice(0, 120);
  return {
    ean: '',
    name,
    nutriscore_grade: null,
    price_huf: null,
    seasonal_score: null,
    availability_confidence: null,
    pack_size: null,
    pack_unit: null,
    retailer_catalog_product_id: null,
    storage_line_key: `__stor__:${keyPart}`,
  };
}

export function buildOffShopProductPick(
  ingredientId: string,
  displayName: string
): ShoppingProductPick {
  const n = displayName.trim() || 'Not from this shop';
  return {
    ean: '',
    name: n,
    nutriscore_grade: null,
    price_huf: null,
    seasonal_score: null,
    availability_confidence: null,
    pack_size: null,
    pack_unit: null,
    retailer_catalog_product_id: null,
    off_shop: true,
    off_shop_ingredient_id: ingredientId,
  };
}
