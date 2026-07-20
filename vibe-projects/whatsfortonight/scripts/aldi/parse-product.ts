/**
 * Parse Aldi HU product HTML into a structured DTO. Prefer JSON-LD when present.
 */

import * as cheerio from 'cheerio';
import type { ParsedStorefrontProduct } from '../../lib/ingestion/types';
import { aldiSelectors, absolutizeHref } from './selectors';

type JsonLd = Record<string, unknown>;

function asArray<T>(x: T | T[] | undefined): T[] {
  if (x === undefined) return [];
  return Array.isArray(x) ? x : [x];
}

function findProductFromLd(nodes: JsonLd[]): JsonLd | null {
  for (const node of nodes) {
    const t = node['@type'];
    const types = asArray(t as string | string[]).map((s) => String(s).toLowerCase());
    if (types.includes('product')) return node;
    if (node['@graph']) {
      const g = findProductFromLd(asArray(node['@graph'] as JsonLd[]));
      if (g) return g;
    }
  }
  return null;
}

function firstImage(node: JsonLd): string | null {
  const img = node.image;
  if (typeof img === 'string') return img;
  if (img && typeof img === 'object' && !Array.isArray(img)) {
    const o = img as { url?: string };
    if (o.url) return o.url;
  }
  if (Array.isArray(img) && img[0]) {
    const first = img[0];
    if (typeof first === 'string') return first;
    if (first && typeof first === 'object' && (first as { url?: string }).url) {
      return String((first as { url: string }).url);
    }
  }
  return null;
}

function offersPrice(node: JsonLd): { price?: string; currency?: string } {
  const offers = node.offers;
  const o = Array.isArray(offers) ? offers[0] : offers;
  if (!o || typeof o !== 'object') return {};
  const rec = o as { price?: string | number; priceCurrency?: string };
  const price = rec.price !== undefined ? String(rec.price) : undefined;
  const currency = rec.priceCurrency ? String(rec.priceCurrency) : undefined;
  return { price, currency };
}

function extractBarcode(node: JsonLd): string | null {
  const gtin =
    (node.gtin13 as string) ||
    (node.gtin12 as string) ||
    (node.gtin8 as string) ||
    (node.gtin as string) ||
    (node.sku as string);
  if (gtin && /^\d{8,14}$/.test(String(gtin).replace(/\s/g, ''))) {
    return String(gtin).replace(/\D/g, '');
  }
  return null;
}

function parseJsonLdScripts(html: string): JsonLd[] {
  const $ = cheerio.load(html);
  const out: JsonLd[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const txt = $(el).text().trim();
    if (!txt) return;
    try {
      out.push(JSON.parse(txt) as JsonLd);
    } catch {
      /* skip */
    }
  });
  return out;
}

export function parseProductHtml(sourceUrl: string, html: string): ParsedStorefrontProduct {
  const $ = cheerio.load(html);
  const ldBlocks = parseJsonLdScripts(html);
  const productLd = findProductFromLd(ldBlocks);

  let name = '';
  let imageUrl: string | null = null;
  let priceText: string | null = null;
  let currency = 'HUF';
  let barcode: string | null = null;

  if (productLd) {
    name = String(productLd.name ?? '').trim();
    imageUrl = firstImage(productLd);
    const off = offersPrice(productLd);
    if (off.price) priceText = off.price;
    if (off.currency) currency = off.currency;
    barcode = extractBarcode(productLd);
  }

  if (!name) {
    name =
      $(aldiSelectors.productTitle).first().text().trim() ||
      $(aldiSelectors.productTitleAlt).first().text().trim();
  }

  if (!imageUrl) {
    const img =
      $(aldiSelectors.image).first().attr('src') ||
      $('meta[property="og:image"]').attr('content') ||
      null;
    imageUrl = img ? absolutizeHref(img, sourceUrl) : null;
  }

  if (!priceText) {
    priceText =
      $(aldiSelectors.price).first().text().trim() ||
      $('meta[itemprop="price"]').attr('content') ||
      null;
  }

  const promoPriceText = $(aldiSelectors.promoPrice).first().text().trim() || null;

  const crumbs: string[] = [];
  $(aldiSelectors.breadcrumbs).each((_, a) => {
    const t = $(a).text().trim();
    if (t) crumbs.push(t);
  });

  const packSizeRaw =
    $(aldiSelectors.packSize).first().text().trim() ||
    extractPackFromTitle(name) ||
    null;

  const ingredientsText =
    $(aldiSelectors.ingredientsSection).text().trim() ||
    findSectionText($, /összetev|ingredient/i) ||
    null;

  const allergenText =
    $(aldiSelectors.allergensSection).text().trim() ||
    findSectionText($, /allerg|allergén/i) ||
    null;

  const nutritionHtmlOrText =
    $(aldiSelectors.nutritionTable).html() ||
    findSectionHtml($, /tápanyag|nutrition|100\s*g/i) ||
    null;

  const storageNotes = findSectionText($, /tárol|fogyasz|felbont/i);
  const availabilityText = findSectionText($, /elérhet|raktár|készlet/i);

  return {
    sourceUrl,
    name: name || 'Unknown product',
    brand: guessBrand(name),
    breadcrumbs: crumbs,
    categoryLabel: crumbs.length ? crumbs[crumbs.length - 1] : null,
    priceText,
    promoPriceText,
    currency,
    imageUrl,
    packSizeRaw,
    ingredientsText,
    allergenText,
    storageNotes,
    availabilityText,
    nutritionHtmlOrText,
    barcode,
    seoCategorySlug: null,
    seoProductSlug: null,
  };
}

function extractPackFromTitle(title: string): string | null {
  const m = title.match(
    /(\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|L|db|dkg))\s*$/i
  );
  return m ? m[1] ?? null : null;
}

function guessBrand(name: string): string | null {
  const first = name.split(/\s+/)[0];
  if (!first) return null;
  if (/^[A-ZÁÉÍÓÖŐÚÜŰ]{2,}/.test(first)) return first;
  return null;
}

function findSectionText($: ReturnType<typeof cheerio.load>, re: RegExp): string | null {
  let found: string | null = null;
  $('h2, h3, h4, dt, strong, .tab-title').each((_, el) => {
    const t = $(el).text();
    if (re.test(t)) {
      const next = $(el).next().text().trim();
      if (next.length > 3) found = next;
    }
  });
  return found;
}

function findSectionHtml($: ReturnType<typeof cheerio.load>, re: RegExp): string | null {
  let found: string | null = null;
  $('h2, h3, h4').each((_, el) => {
    const t = $(el).text();
    if (re.test(t)) {
      const tbl = $(el).next('table');
      if (tbl.length) found = tbl.html() ?? null;
    }
  });
  return found;
}
