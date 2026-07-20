/**
 * Central place for storefront-specific selectors and URL heuristics.
 * Aldi Hungary uses the ROKSH shop shell; DOM may change — adjust here only.
 */

import { ALDI_HU_ORIGIN } from './constants';

/** Cheerio selectors — tune after inspecting live HTML or saved snapshots. */
export const aldiSelectors = {
  /** Primary product title */
  productTitle: 'h1',
  /** Fallback title */
  productTitleAlt: '[data-product-name], .product-title, .pdp-title',
  /** Price container text (Hungarian Ft) */
  price: '.price, [data-price], .product-price, [itemprop="price"]',
  /** Promo / club price */
  promoPrice: '.promo-price, .old-price, .was-price, [data-promo-price]',
  /** Hero image */
  image: '.product-image img, [data-product-image] img, img[itemprop="image"]',
  /** Breadcrumb nav */
  breadcrumbs: 'nav[aria-label="breadcrumb"] a, .breadcrumb a, [class*="breadcrumb"] a',
  /** Link discovery on listing pages */
  listingProductCards: 'a[href]',
  /** Pack size near title */
  packSize: '.product-size, .pack-size, [data-pack-size]',
  /** Tab panels for details */
  ingredientsSection: '#ingredients, [data-tab="ingredients"], .ingredients',
  allergensSection: '#allergens, [data-tab="allergens"], .allergens',
  nutritionTable: 'table.nutrition, table[data-nutrition], .nutrition-table table',
} as const;

const CATEGORY_PATH_RE =
  /(\/(kategori|category|c|termekek|products|termekcsoport)[^?#]*)/i;

/** Heuristic: category / listing URLs (not product detail). */
export function isProbablyCategoryUrl(pathname: string): boolean {
  if (!pathname || pathname === '/') return false;
  if (isProbablyProductUrl(pathname)) return false;
  return (
    CATEGORY_PATH_RE.test(pathname) ||
    /kategori/i.test(pathname) ||
    /termekek/i.test(pathname) ||
    /shop\//i.test(pathname)
  );
}

/**
 * Heuristic: product detail URLs. Adjust when you have stable paths from network tab.
 */
export function isProbablyProductUrl(pathname: string): boolean {
  if (!pathname) return false;
  return (
    /\/(termek|product|p|detail|item)\b/i.test(pathname) ||
    /\/\d{5,}[^/]*$/i.test(pathname) ||
    /-[pP]-\d+/i.test(pathname)
  );
}

export function absolutizeHref(href: string, base: string = ALDI_HU_ORIGIN): string | null {
  try {
    const u = new URL(href.trim(), base);
    if (u.hostname.replace(/^www\./, '') !== new URL(ALDI_HU_ORIGIN).hostname.replace(/^www\./, '')) {
      return null;
    }
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}
