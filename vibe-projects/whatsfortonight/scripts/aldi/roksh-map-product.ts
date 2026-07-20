/**
 * Map ROKSH CategoryProductList DTO → ParsedStorefrontProduct for normalizeParsedProduct.
 */

import type { ParsedStorefrontProduct } from '../../lib/ingestion/types';
import { ALDI_HU_ORIGIN } from './constants';

function scene7Barcode(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  const m = imageUrl.match(/(?:\/|_)(hu_)?(\d{8,14})\b/i);
  if (!m?.[2]) return null;
  return m[2].replace(/\D/g, '');
}

/** Stable public URL for dedupe in retailer_catalog_products.source_url */
export function rokshProductSourceUrl(productId: number): string {
  return `${ALDI_HU_ORIGIN}/kinalat/termek/${productId}`;
}

export function rokshCategoryProductToParsed(row: Record<string, unknown>): ParsedStorefrontProduct {
  const productID = Number(row['productID']);
  if (!Number.isFinite(productID) || productID <= 0) {
    throw new Error('ROKSH product payload missing valid productID');
  }
  const productName = String(row['productName'] ?? '').trim();
  const prov = row['productProvider'];
  const firstProv =
    Array.isArray(prov) && prov[0] && typeof prov[0] === 'object'
      ? (prov[0] as Record<string, unknown>)
      : null;
  const nameFromProv = firstProv ? String(firstProv['providerProductName'] ?? '').trim() : '';
  const name = productName || nameFromProv || 'Unknown product';

  const price = row['price'];
  const priceNum = typeof price === 'number' ? price : Number(price);
  const priceText =
    Number.isFinite(priceNum) && priceNum > 0 ? `${Math.round(priceNum)} Ft` : null;

  const details = row['productDetails'];
  const det =
    details && typeof details === 'object' ? (details as Record<string, unknown>) : null;

  const cat = row['category'];
  const catRec = cat && typeof cat === 'object' ? (cat as Record<string, unknown>) : null;
  const categoryLabel = catRec ? String(catRec['categoryName'] ?? '') : null;
  const breadcrumbs = categoryLabel ? [categoryLabel] : [];

  const img =
    (typeof row['mediaUrlL'] === 'string' && row['mediaUrlL']) ||
    (typeof row['mediaUrlM'] === 'string' && row['mediaUrlM']) ||
    (firstProv && typeof firstProv['providerProductImageUrl'] === 'string'
      ? firstProv['providerProductImageUrl']
      : null);

  const ingredientsText =
    det && typeof det['ingredients'] === 'string' ? det['ingredients'].trim() : null;
  const allergenText =
    det && typeof det['allergenic'] === 'string' ? det['allergenic'].trim() : null;
  const nutritionHtmlOrText =
    det && typeof det['textualNutrition'] === 'string' ? det['textualNutrition'] : null;

  const barcode =
    scene7Barcode(
      firstProv && typeof firstProv['providerProductImageUrl'] === 'string'
        ? firstProv['providerProductImageUrl']
        : null
    ) ||
    scene7Barcode(typeof img === 'string' ? img : null);

  const brandRaw = typeof row['brand'] === 'string' ? row['brand'].trim() : '';
  const brand = brandRaw.length > 0 ? brandRaw : null;

  const seoProductRaw =
    typeof row['sEOName'] === 'string' ? row['sEOName'].trim() : '';
  const seoCategoryRaw =
    typeof row['categorySEOName'] === 'string' ? row['categorySEOName'].trim() : '';
  const progFromCategory =
    catRec && typeof catRec['progID'] === 'string' ? String(catRec['progID']).trim() : '';
  const seoCategorySlug = (seoCategoryRaw || progFromCategory || '').trim() || null;
  const seoProductSlug = seoProductRaw || null;

  return {
    sourceUrl: rokshProductSourceUrl(productID),
    name,
    brand,
    breadcrumbs,
    categoryLabel: categoryLabel || null,
    priceText,
    promoPriceText: null,
    currency: 'HUF',
    imageUrl: typeof img === 'string' ? img : null,
    packSizeRaw: null,
    ingredientsText,
    allergenText: allergenText || null,
    storageNotes:
      det && typeof det['storing'] === 'string' && det['storing'].trim()
        ? String(det['storing'])
        : null,
    availabilityText: row['available'] === false ? 'Nem elérhető' : null,
    nutritionHtmlOrText: nutritionHtmlOrText || null,
    barcode,
    seoCategorySlug,
    seoProductSlug,
  };
}
