/**
 * Build text for retailer → ingredient matching: Hungarian product title + English gloss
 * (produce, meat, dairy, bakery, etc.) + English hints from storefront breadcrumbs.
 *
 * Breadcrumb translations are keyed by the exact HU strings in `output/unique-breadcrumbs.txt`
 * and live in `data/retailer-breadcrumb-en.tsv` (keep them in sync when you refresh breadcrumbs).
 * Those English phrases are appended to the embedding text so aisles like “Burgonyafélék”
 * steer vectors toward potato / sweet-potato ingredients even when the product title is opaque.
 *
 * Used for Cloudflare embeddings and Dice token overlap so HU/EN catalog ↔ ingredients align.
 */

import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..', '..');

let breadcrumbEnCache: Record<string, string> | null = null;

function loadBreadcrumbEnMap(): Record<string, string> {
  if (breadcrumbEnCache) return breadcrumbEnCache;
  try {
    const raw = readFileSync(
      join(REPO_ROOT, 'data', 'retailer-breadcrumb-en.tsv'),
      'utf8'
    );
    const map: Record<string, string> = {};
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const tab = line.indexOf('\t');
      if (tab === -1) continue;
      const hu = line.slice(0, tab).trimEnd();
      const en = line.slice(tab + 1).trim();
      if (hu) map[hu] = en;
    }
    breadcrumbEnCache = map;
  } catch {
    breadcrumbEnCache = {};
  }
  return breadcrumbEnCache;
}

/** Ordered (more specific before general). */
const HU_TITLE_GLOSS: { re: RegExp; en: string }[] = [
  /** "Tofu" is often Latin script in HU packaging; not dairy despite plant-cheese aisles */
  { re: /\btofu\b/giu, en: 'firm tofu soy curd plant protein not dairy' },
  { re: /\bédesburgony[aá]\b/giu, en: 'sweet potato' },
  { re: /\bédes\s*burgony[aá]\b/giu, en: 'sweet potato' },
  /** Iceberg lettuce — avoid spurious hits on animal fats (e.g. Schmaltz) */
  { re: /\bjégsaláta\b/giu, en: 'iceberg lettuce head lettuce' },
  { re: /\bjég\s*saláta\b/giu, en: 'iceberg lettuce' },
  { re: /\bpetrezselyem\s*gyökér\b/giu, en: 'parsley root' },
  { re: /\bgyöngy\s*hagyma\b/giu, en: 'pearl onion' },
  { re: /\bfokhagyma\b/giu, en: 'garlic' },
  { re: /\bvörös\s*hagyma\b/giu, en: 'red onion' },
  { re: /\blilahagyma\b/giu, en: 'red onion' },
  { re: /\búj\s*burgonya\b/giu, en: 'new potato' },
  { re: /\bburgonya\b/giu, en: 'potato' },
  { re: /\bparadicsom\b/giu, en: 'tomato' },
  { re: /\buborka\b/giu, en: 'cucumber' },
  { re: /\bbazsalikom\b/giu, en: 'basil' },
  { re: /\báfonya\b/giu, en: 'blueberry' },
  { re: /\bkaliforniai\s+paprika\b/giu, en: 'bell pepper' },
  { re: /\bpaprika\s+kaliforniai\b/giu, en: 'bell pepper' },
  { re: /\bpaprika\b/giu, en: 'bell pepper' },
  { re: /\brepa\b/giu, en: 'beetroot' },
  { re: /\brépa\b/giu, en: 'carrot' },
  { re: /\bsárgarépa\b/giu, en: 'carrot' },
  { re: /\bzeller\b/giu, en: 'celery' },
  { re: /\bkaralábé\b/giu, en: 'kohlrabi' },
  { re: /\bfehérrépa\b/giu, en: 'turnip' },
  { re: /\bbrokkoli\b/giu, en: 'broccoli' },
  { re: /\bkarfiol\b/giu, en: 'cauliflower' },
  { re: /\bkáposzta\b/giu, en: 'cabbage' },
  { re: /\bspenót\b/giu, en: 'spinach' },
  { re: /\bsaláta\b/giu, en: 'lettuce salad' },
  { re: /\bavokádó\b/giu, en: 'avocado' },
  { re: /\bcukkini\b/giu, en: 'zucchini' },
  { re: /\bpadlizsán\b/giu, en: 'eggplant' },
  { re: /\btök\b/giu, en: 'squash pumpkin' },
  { re: /\bgomba\b/giu, en: 'mushroom' },
  { re: /\bcsirkemell\b/giu, en: 'chicken breast' },
  { re: /\bcsirke\s*mell\b/giu, en: 'chicken breast' },
  { re: /\bcsirkecomb\b/giu, en: 'chicken thigh' },
  { re: /\bcsirke\s*comb\b/giu, en: 'chicken thigh' },
  { re: /\bcsirke\b/giu, en: 'chicken' },
  { re: /\bpulyka\b/giu, en: 'turkey' },
  { re: /\bmarha\b/giu, en: 'beef' },
  { re: /\bsertés\b/giu, en: 'pork' },
  { re: /\bbárány\b/giu, en: 'lamb' },
  { re: /\bborjú\b/giu, en: 'veal' },
  { re: /\blazac\b/giu, en: 'salmon' },
  { re: /\btonhal\b/giu, en: 'tuna' },
  { re: /\bhering\b/giu, en: 'herring' },
  { re: /\btúró\b/giu, en: 'curd cheese cottage cheese' },
  { re: /\btejföl\b/giu, en: 'sour cream' },
  { re: /\bjoghurt\b/giu, en: 'yogurt' },
  { re: /\bkefir\b/giu, en: 'kefir' },
  { re: /\btej\b/giu, en: 'milk' },
  { re: /\bvaj\b/giu, en: 'butter' },
  { re: /\bsajt\b/giu, en: 'cheese' },
  { re: /\bcitroml[eé]\b/giu, en: 'lemon juice' },
  { re: /\bcitrom\b/giu, en: 'lemon' },
  { re: /\bkrist[aá]lycukor\b/giu, en: 'granulated sugar white sugar' },
  { re: /\brisz\b/giu, en: 'rice' },
  { re: /\btészta\b/giu, en: 'pasta' },
  { re: /\bliszt\b/giu, en: 'flour' },
  { re: /\bcukor\b/giu, en: 'sugar' },
  { re: /\bméz\b/giu, en: 'honey' },
  { re: /\bolaj\b/giu, en: 'oil' },
  { re: /\btojás\b/giu, en: 'egg' },
];

/**
 * Append English grocery terms implied by common Hungarian retail product titles.
 */
export function augmentHuRetailTitleForMatching(name: string): string {
  const extra = new Set<string>();
  for (const { re, en } of HU_TITLE_GLOSS) {
    re.lastIndex = 0;
    if (re.test(name)) {
      for (const w of en.split(/\s+/)) {
        if (w.length > 1) extra.add(w);
      }
    }
  }
  if (extra.size === 0) return name.trim();
  return `${name.trim()} | ${[...extra].join(' ')}`;
}

function breadcrumbsArray(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.map((x) => String(x).trim()).filter(Boolean);
}

/**
 * English hints for each breadcrumb label (Aldi HU); unknown labels omitted.
 */
export function englishHintsFromBreadcrumbs(breadcrumbsJson: unknown): string[] {
  const map = loadBreadcrumbEnMap();
  const labels = breadcrumbsArray(breadcrumbsJson);
  const out: string[] = [];
  for (const lab of labels) {
    const en = map[lab];
    if (en && en.trim()) out.push(en.trim());
  }
  return out;
}

/**
 * Single string for embedding + hybrid Dice: HU title (+ gloss) + optional DB `en_name`
 * + English breadcrumb hints. `en_name` is the translated shelf title and aligns with `ingredients.name`.
 */
export function matchTextForRetailerIngredientMapping(
  productName: string,
  breadcrumbsJson: unknown,
  enName?: string | null
): string {
  const title = augmentHuRetailTitleForMatching(productName);
  const en = enName?.trim();
  const hints = englishHintsFromBreadcrumbs(breadcrumbsJson);
  const parts: string[] = [title];
  if (en) parts.push(`en: ${en}`);
  if (hints.length > 0) parts.push(hints.join(' · '));
  return parts.join(' | ');
}
