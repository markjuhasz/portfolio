/**
 * Normalize Hungarian storefront strings into DB-ready fields.
 */

import type { InternalCategory, NutritionFacts, ParsedStorefrontProduct } from '../../lib/ingestion/types';
import { SOURCE_REGION, SOURCE_STORE_CHAIN } from './constants';

export type NormalizedCatalogRow = {
  store_chain: string;
  region: string;
  name: string;
  brand: string | null;
  /** Mapped internal bucket (produce, dairy, …). */
  category: InternalCategory;
  breadcrumbs_json: string[] | null;
  pack_size: string | null;
  unit: string | null;
  image_url: string | null;
  source_url: string;
  /** ROKSH storefront SEO segments; see lib/retail/aldi-storefront-url.ts */
  seo_category_slug: string | null;
  seo_product_slug: string | null;
  ingredients_text: string | null;
  allergen_text: string | null;
  storage_notes: string | null;
  availability_text: string | null;
  barcode_hint: string | null;
  price: number | null;
  promo_price: number | null;
  currency: string;
  nutrition: NutritionFacts | null;
};

/** Parse Hungarian price strings: "1 299 Ft", "1299,00 Ft", "1299 Ft" */
export function parseHungarianPrice(text: string | null | undefined): number | null {
  if (!text) return null;
  const t = text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const numPart = t
    .replace(/ft\.?|huf/gi, '')
    .replace(/\s/g, '')
    .replace(',', '.');
  const m = numPart.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export type PackSizeParse = { quantity: number | null; unit: string | null; display: string | null };

/** Parse pack strings: "500 g", "1 l", "6 x 100 g" */
export function parsePackSize(text: string | null | undefined): PackSizeParse {
  if (!text) return { quantity: null, unit: null, display: text ?? null };
  const t = text.replace(/\u00a0/g, ' ').trim();
  const mult = t.match(/^(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l|L|db)\s*$/i);
  if (mult) {
    const unit = normalizeUnit(mult[3]);
    const q = Number(mult[2].replace(',', '.'));
    return {
      quantity: Number.isFinite(q) ? q : null,
      unit,
      display: t,
    };
  }
  const simple = t.match(/(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l|L|db|dkg)\b/i);
  if (simple) {
    const q = Number(simple[1].replace(',', '.'));
    return {
      quantity: Number.isFinite(q) ? q : null,
      unit: normalizeUnit(simple[2]),
      display: t,
    };
  }
  return { quantity: null, unit: null, display: t };
}

function normalizeUnit(u: string): string | null {
  const x = u.toLowerCase();
  if (x === 'l') return 'l';
  if (x === 'ml') return 'ml';
  if (x === 'kg') return 'kg';
  if (x === 'g' || x === 'dkg') return 'g';
  if (x === 'db') return 'piece';
  return u;
}

const HU_CATEGORY_KEYWORDS: { re: RegExp; cat: InternalCategory }[] = [
  { re: /zöldség|gyümölcs|saláta|gyüm/i, cat: 'produce' },
  { re: /tej|sajt|joghurt|tejföl|vaj|tojás|tejtermék/i, cat: 'dairy' },
  { re: /hús|hal|szárnyas|kolbász|sonka|marha|csirke|pulyka|halak|protein/i, cat: 'protein' },
  { re: /kenyér|péksüt|pékség|pék/i, cat: 'bakery' },
  { re: /fagy|fagylalt|mirelit/i, cat: 'frozen' },
  { re: /snack|chips|csoki|keksz|nas/i, cat: 'snacks' },
  { re: /üdít|víz|sör|bor|ital|lé|tea|kávé/i, cat: 'drinks' },
  { re: /tészta|konzerv|liszt|cukor|olaj|ecet|fűszer|pantry|száraz/i, cat: 'pantry' },
];

export function mapAldiCategoryToInternal(categoryText: string | null | undefined): InternalCategory {
  if (!categoryText) return 'other';
  const s = categoryText.toLowerCase();
  for (const { re, cat } of HU_CATEGORY_KEYWORDS) {
    if (re.test(s)) return cat;
  }
  return 'other';
}

/**
 * ROKSH `textualNutrition` is XML: `<Nutrient><Name>Energia (kJ)</Name><Values><Value>426</Value>…`.
 * Strip-tags-only parsing fails because values are not adjacent to labels in flattened text.
 */
export function extractNutritionFromRokshTextualNutritionXml(
  xml: string | null | undefined
): NutritionFacts | null {
  if (!xml) return null;
  const raw = xml.trim();
  if (!raw || !/<nutrient\b/i.test(raw)) return null;

  const out: NutritionFacts = { basis: /\b100\s*ml\b/i.test(raw) ? '100ml' : '100g' };

  const parseNum = (s: string): number | null => {
    const t = s.replace(/\u00a0/g, ' ').trim().replace(/\s/g, '').replace(',', '.');
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };

  const firstValueInValuesBlock = (valuesBlock: string): string | null => {
    const iter = valuesBlock.matchAll(/<Value[^>]*>([^<]*)<\/Value>/gi);
    for (const m of iter) {
      const v = m[1].trim();
      if (v !== '') return v;
    }
    return null;
  };

  const blockRe =
    /<Nutrient[^>]*>\s*<Name>([^<]*)<\/Name>\s*<Values>([\s\S]*?)<\/Values>\s*<\/Nutrient>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(raw)) !== null) {
    const nameNorm = m[1]
      .trim()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase();
    const valStr = firstValueInValuesBlock(m[2]);
    if (valStr == null) continue;
    const num = parseNum(valStr);
    if (num === null) continue;

    const isKj = /energia/.test(nameNorm) && /\(kj\)|\bkj\b/.test(nameNorm);
    const isKcal = /(?:^|\s)kcal(?:\s|$)/.test(nameNorm) || /^kal[oó]ria/.test(nameNorm);
    const isSugar =
      /amelyb[oó].*cuk|cukrok|of\s+which\s+sugars|\bcukor\b/.test(nameNorm) &&
      !/sz[eé]nhidr[aá]t/.test(nameNorm);
    const isSaturated =
      /tel[ií]tett|zs[ií]rsav|saturated|of\s+which\s+saturates/.test(nameNorm);
    const isCarbs = /sz[eé]nhidr[aá]t|carbohydrate/.test(nameNorm) && !isSugar;
    const isFat =
      (/zs[ií]r|\bfat\b/.test(nameNorm) || /zs[ií]r\s*\(g\)/.test(nameNorm)) &&
      !isSaturated &&
      !/zs[ií]rsav/.test(nameNorm);

    if (isKj) {
      out.energyKj = num;
    } else if (isKcal) {
      out.energyKcal = num;
    } else if (isSugar) {
      out.sugar = num;
    } else if (isSaturated) {
      out.saturatedFat = num;
    } else if (isCarbs) {
      out.carbs = num;
    } else if (isFat) {
      out.fat = num;
    } else if (/rost|fibre|fiber/.test(nameNorm)) {
      out.fiber = num;
    } else if (/feh[eé]rje|protein/.test(nameNorm)) {
      out.protein = num;
    } else if (/^s[oó]\b|salt|s[oó]\s*\(g\)/.test(nameNorm)) {
      out.salt = num;
    }
  }

  const hasAny = [
    out.energyKj,
    out.energyKcal,
    out.fat,
    out.saturatedFat,
    out.carbs,
    out.sugar,
    out.fiber,
    out.protein,
    out.salt,
  ].some((v) => v !== undefined && v !== null && !Number.isNaN(v));

  return hasAny ? out : null;
}

/** Parse nutrition from HTML table or plain blob (Hungarian + English labels). */
export function extractNutritionTable(htmlOrText: string | null | undefined): NutritionFacts | null {
  if (!htmlOrText) return null;
  const raw = htmlOrText.trim();
  if (!raw) return null;

  if (/<nutrient\b/i.test(raw)) {
    const fromRoksh = extractNutritionFromRokshTextualNutritionXml(raw);
    if (fromRoksh) return fromRoksh;
  }

  const textBlob = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();

  const out: NutritionFacts = { basis: '100g' };

  if (/100\s*ml|\/\s*100\s*ml|per\s*100\s*ml/i.test(textBlob)) {
    out.basis = '100ml';
  }

  const grab = (re: RegExp): number | undefined => {
    const m = textBlob.match(re);
    if (!m?.[1]) return undefined;
    return Number(String(m[1]).replace(',', '.'));
  };

  out.energyKj = grab(/(?:energia|energy)[^0-9]{0,24}?(\d+(?:[.,]\d+)?)\s*kj/i);
  out.energyKcal =
    grab(/(\d+(?:[.,]\d+)?)\s*kcal/i) ?? grab(/kal[oó]ria[^0-9]{0,12}?(\d+(?:[.,]\d+)?)/i);
  out.saturatedFat = grab(
    /(?:tel[ií]tett|zs[ií]rsav|saturated)[^0-9]{0,24}?(\d+(?:[.,]\d+)?)\s*g/i
  );
  out.sugar =
    grab(/amelyb[oó][^0-9]{0,20}?cuk[^0-9]{0,12}?(\d+(?:[.,]\d+)?)\s*g/i) ??
    grab(/cukrok[^0-9]{0,12}?(\d+(?:[.,]\d+)?)\s*g/i) ??
    grab(/(?:cukor|of which sugars|sugar)[^0-9]{0,12}?(\d+(?:[.,]\d+)?)\s*g/i);
  out.carbs = grab(/(?:sz[eé]nhidr[aá]t|carbohydrate)[^0-9]{0,12}?(\d+(?:[.,]\d+)?)\s*g/i);
  out.fat = grab(/zs[ií]r\s*\(g\)[^0-9]{0,12}?(\d+(?:[.,]\d+)?)/i);
  out.fiber = grab(/(?:rost|fibre|fiber)[^0-9]{0,12}?(\d+(?:[.,]\d+)?)\s*g/i);
  out.protein = grab(/(?:fehérje|protein)[^0-9]{0,12}?(\d+(?:[.,]\d+)?)\s*g/i);
  out.salt = grab(/(?:só|salt)[^0-9]{0,12}?(\d+(?:[.,]\d+)?)\s*g/i);

  const hasAny = [
    out.energyKj,
    out.energyKcal,
    out.fat,
    out.saturatedFat,
    out.carbs,
    out.sugar,
    out.fiber,
    out.protein,
    out.salt,
  ].some((v) => v !== undefined && v !== null && !Number.isNaN(v));

  return hasAny ? out : null;
}

export function normalizeParsedProduct(p: ParsedStorefrontProduct): NormalizedCatalogRow {
  const pack = parsePackSize(p.packSizeRaw ?? extractPackFromName(p.name));
  const crumbs = p.breadcrumbs?.length ? p.breadcrumbs : null;
  const crumbJoined = crumbs?.join(' > ') ?? null;
  const internal = mapAldiCategoryToInternal(crumbJoined ?? p.categoryLabel ?? null);

  const price = parseHungarianPrice(p.priceText);
  const promo = parseHungarianPrice(p.promoPriceText);
  const nutrition = extractNutritionTable(p.nutritionHtmlOrText);

  return {
    store_chain: SOURCE_STORE_CHAIN,
    region: SOURCE_REGION,
    name: p.name.trim(),
    brand: p.brand ?? null,
    category: internal,
    breadcrumbs_json: crumbs,
    pack_size: pack.display,
    unit: pack.unit,
    image_url: p.imageUrl ?? null,
    source_url: p.sourceUrl,
    seo_category_slug: p.seoCategorySlug?.trim() || null,
    seo_product_slug: p.seoProductSlug?.trim() || null,
    ingredients_text: p.ingredientsText ?? null,
    allergen_text: p.allergenText ?? null,
    storage_notes: p.storageNotes ?? null,
    availability_text: p.availabilityText ?? null,
    barcode_hint: p.barcode?.replace(/\D/g, '') || null,
    price,
    promo_price: promo,
    currency: p.currency || 'HUF',
    nutrition,
  };
}

function extractPackFromName(name: string): string | null {
  const m = name.match(/(\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|L|db))\s*$/i);
  return m ? m[1] ?? null : null;
}
