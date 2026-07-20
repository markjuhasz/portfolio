/**
 * Aldi Hungary (ROKSH) public shop URLs use /termekek/{categorySeo}/{productSeo}?s=...
 * Internal API dedupe URLs stay /kinalat/termek/{id}.
 */

const ALDI_HU_ORIGIN = 'https://shop.aldi.hu';

/** ROKSH exposes ASCII slugs on CategoryProductList rows (`sEOName`, `categorySEOName`). */
export function buildAldiStorefrontProductUrl(
  categorySeoSlug: string,
  productSeoSlug: string
): string {
  const cat = categorySeoSlug.trim().toLowerCase();
  const prod = productSeoSlug.trim();
  if (!cat || !prod) {
    throw new Error('buildAldiStorefrontProductUrl: empty category or product slug');
  }
  const base = `${ALDI_HU_ORIGIN}/termekek/${cat}/${prod}`;
  const u = new URL(base);
  u.searchParams.set('s', prod);
  return u.toString();
}

/**
 * Fallback when SEO slugs are missing: site search (same `s` param as PDP deep links).
 * Uses a short ASCII-ish query derived from the product name.
 */
export function buildAldiStorefrontSearchUrl(searchPhrase: string): string {
  const q = slugifyForAldiSearch(searchPhrase);
  if (!q) {
    return `${ALDI_HU_ORIGIN}/`;
  }
  const u = new URL(ALDI_HU_ORIGIN);
  u.searchParams.set('s', q);
  return u.toString();
}

function slugifyForAldiSearch(s: string): string {
  const t = s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  return t;
}

export function resolveAldiStorefrontUrl(input: {
  seo_category_slug: string | null;
  seo_product_slug: string | null;
  productName: string;
  legacySourceUrl: string;
}): string {
  if (input.seo_category_slug?.trim() && input.seo_product_slug?.trim()) {
    try {
      return buildAldiStorefrontProductUrl(input.seo_category_slug, input.seo_product_slug);
    } catch {
      /* fall through */
    }
  }
  const search = buildAldiStorefrontSearchUrl(input.productName);
  if (search !== `${ALDI_HU_ORIGIN}/`) return search;
  return input.legacySourceUrl;
}
