import './load-env';

import { createHash } from 'node:crypto';
import { load as loadHtml } from 'cheerio';
import { sql } from '../lib/db';

type Difficulty = 'easy' | 'medium' | 'hard' | null;

type ScrapeOptions = {
  sitemapUrl: string;
  urls: string[];
  limit?: number;
  offset: number;
  progressEvery: number;
  dryRun: boolean;
  purgeBeforeImport: boolean;
};

const DEFAULT_SITEMAP_CANDIDATES = [
  'https://www.bbcgoodfood.com/sitemap.xml',
  'https://www.bbcgoodfood.com/sitemaps.xml',
  'https://www.bbcgoodfood.com/sitemaps/recipes.xml',
];

type ScrapedRecipe = {
  sourceId: string;
  sourceUrl: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  servings: number;
  prepTime: number | null;
  cookTime: number | null;
  difficulty: Difficulty;
  cuisine: string | null;
  category: string | null;
  nutritionPerServing?: {
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    sugarG?: number;
    fiberG?: number;
    sodiumMg?: number;
  };
  ingredients: Array<{
    id: string;
    name: string;
    quantity: number;
    unit: string;
    notes: string | null;
    group: string | null;
  }>;
  instructions: string[];
  tags: string[];
  metadata: Record<string, unknown>;
};

const ACTIVE_SOURCE_PROVIDER = 'recipeitems';
const ACTIVE_CORPUS_TAG = 'recipeitems-latest';
const BBC_SOURCE_TAG = 'bbc-goodfood';

const UNIT_ALIASES: Record<string, string> = {
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  ml: 'ml',
  l: 'l',
  tsp: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  tbsp: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  cup: 'cup',
  cups: 'cup',
  oz: 'oz',
  lb: 'lb',
  lbs: 'lb',
  clove: 'clove',
  cloves: 'clove',
  pinch: 'pinch',
  dash: 'dash',
  can: 'can',
  cans: 'can',
  piece: 'piece',
  pieces: 'piece',
  whole: 'piece',
  stalk: 'piece',
  stalks: 'piece',
};

const FRACTION_CHAR_TO_ASCII: Record<string, string> = {
  '¼': '1/4',
  '½': '1/2',
  '¾': '3/4',
  '⅐': '1/7',
  '⅑': '1/9',
  '⅒': '1/10',
  '⅓': '1/3',
  '⅔': '2/3',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};

const NOTE_WORDS = new Set([
  'chopped',
  'roughly',
  'finely',
  'halved',
  'sliced',
  'diced',
  'minced',
  'peeled',
  'skinless',
  'boneless',
  'trimmed',
  'to',
  'serve',
  'for',
  'garnish',
]);

type CatalogEntry = {
  canonical: string;
  key: string;
};

let ingredientCatalog: CatalogEntry[] = [];

function parseArgs(argv: string[]): ScrapeOptions {
  const options: ScrapeOptions = {
    sitemapUrl: 'https://www.bbcgoodfood.com/sitemaps/recipes.xml',
    urls: [],
    offset: 0,
    progressEvery: 25,
    dryRun: false,
    purgeBeforeImport: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--sitemap':
        if (!next) throw new Error('--sitemap requires a URL');
        options.sitemapUrl = next;
        i++;
        break;
      case '--limit':
        if (!next) throw new Error('--limit requires a number');
        options.limit = Math.max(1, Number(next));
        i++;
        break;
      case '--url':
        if (!next) throw new Error('--url requires a URL');
        options.urls.push(next.replace(/\/+$/, ''));
        i++;
        break;
      case '--offset':
        if (!next) throw new Error('--offset requires a number');
        options.offset = Math.max(0, Number(next));
        i++;
        break;
      case '--progress-every':
        if (!next) throw new Error('--progress-every requires a number');
        options.progressEvery = Math.max(1, Number(next));
        i++;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--purge-bbc-before-import':
        options.purgeBeforeImport = true;
        break;
      case '--help':
        console.log(`Usage: npm run recipes:scrape-bbc -- [options]

Scrapes BBC Goodfood recipe pages from sitemap(s), maps them to internal schema,
and upserts into public.recipes tagged with _wftCorpusSource=bbc-goodfood.

Options:
  --sitemap <url>                Sitemap index/urlset URL
  --url <url>                    Explicit recipe URL (repeatable, bypasses sitemap discovery)
  --limit <n>                    Process only first n recipe URLs
  --offset <n>                   Skip first n discovered recipe URLs
  --progress-every <n>           Print progress every n pages
  --purge-bbc-before-import      Delete current BBC-tagged rows first
  --dry-run                      Parse only (no DB writes)
  --help                         Show this message`);
        process.exit(0);
      default:
        break;
    }
  }

  return options;
}

function hashText(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function normalizeCatalogKey(value: string): string {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[(),]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFractions(value: string): string {
  return value
    .replace(/[¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (char) => ` ${FRACTION_CHAR_TO_ASCII[char] ?? char} `)
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFraction(value: string): number | null {
  const m = value.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!m) return null;
  const num = Number(m[1]);
  const den = Number(m[2]);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  return num / den;
}

function parseQuantityToken(token: string): number | null {
  const clean = token.trim();
  if (!clean) return null;
  if (/^\d+(?:\.\d+)?$/.test(clean)) return Number(clean);
  const frac = parseFraction(clean);
  if (frac != null) return frac;
  const mixed = clean.match(/^(\d+)\s+(\d+\s*\/\s*\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const tail = parseFraction(mixed[2]);
    if (tail != null) return whole + tail;
  }
  return null;
}

function parseLeadingQuantityAndUnit(value: string): { quantity: number; unit: string; rest: string } {
  const text = normalizeFractions(value);
  const qtyUnitAttached = text.match(/^(\d+(?:\.\d+)?|\d+\s*\/\s*\d+)([a-zA-Z]+)\b\s*(.*)$/);
  if (qtyUnitAttached) {
    const quantity = parseQuantityToken(qtyUnitAttached[1]) ?? 1;
    const unit = UNIT_ALIASES[qtyUnitAttached[2].toLowerCase()] ?? 'item';
    return {
      quantity: quantity > 0 ? quantity : 1,
      unit,
      rest: normalizeText(qtyUnitAttached[3] ?? ''),
    };
  }

  const mixedOrSimple = text.match(
    /^(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\b\s*([a-zA-Z]+)?\s*(.*)$/
  );
  if (mixedOrSimple) {
    const quantity = parseQuantityToken(mixedOrSimple[1]) ?? 1;
    const maybeUnit = (mixedOrSimple[2] ?? '').toLowerCase();
    const mapped = UNIT_ALIASES[maybeUnit];
    if (mapped) {
      return {
        quantity: quantity > 0 ? quantity : 1,
        unit: mapped,
        rest: normalizeText(mixedOrSimple[3] ?? ''),
      };
    }
    const rest = normalizeText([mixedOrSimple[2] ?? '', mixedOrSimple[3] ?? ''].join(' '));
    return {
      quantity: quantity > 0 ? quantity : 1,
      unit: 'item',
      rest,
    };
  }

  return { quantity: 1, unit: 'item', rest: normalizeText(text) };
}

function findBestCatalogMatch(text: string): { name: string; matched: string } | null {
  const key = normalizeCatalogKey(text);
  if (!key) return null;
  let best: { name: string; matched: string; score: number } | null = null;

  for (const entry of ingredientCatalog) {
    const singular = entry.key;
    const plural = singular.endsWith('s') ? singular : `${singular}s`;
    const variants = [singular, plural];
    for (const variant of variants) {
      const re = new RegExp(`\\b${variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const hit = key.match(re);
      if (!hit) continue;
      const score = variant.length;
      if (!best || score > best.score) {
        best = { name: entry.canonical, matched: hit[0], score };
      }
    }
  }
  return best ? { name: best.name, matched: best.matched } : null;
}

async function loadIngredientCatalogFromDb(): Promise<void> {
  const rows = (await sql`
    SELECT name
    FROM public.ingredients
    WHERE name IS NOT NULL
      AND btrim(name) <> ''
  `) as Array<{ name?: string }>;

  const allNames = rows
    .map((r) => normalizeText(String(r.name ?? '')))
    .filter(Boolean);

  ingredientCatalog = Array.from(new Set(allNames.map((v) => normalizeCatalogKey(v)).filter(Boolean))).map(
    (key) => {
      const canonical = allNames.find((item) => normalizeCatalogKey(item) === key) ?? key;
      return { canonical, key };
    }
  );
}

function splitIngredientAndNotes(value: string): { name: string; notes: string | null } | null {
  const clean = normalizeText(value);
  if (!clean) return null;
  const matched = findBestCatalogMatch(clean);
  if (!matched) return { name: clean, notes: null };

  const escaped = matched.matched.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const remaining = normalizeText(clean.replace(new RegExp(`\\b${escaped}\\b`, 'i'), ' '));
  if (!remaining) return { name: matched.name, notes: null };

  const words = remaining.toLowerCase().split(/\s+/);
  const mostlyNotes = words.every((w) => NOTE_WORDS.has(w) || ['and', ',', '-'].includes(w));
  return {
    name: matched.name,
    notes: mostlyNotes ? remaining : remaining,
  };
}

function parseIsoDurationMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = value.match(/^P(?:\d+D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!m) return null;
  const hours = Number(m[1] ?? 0);
  const minutes = Number(m[2] ?? 0);
  const seconds = Number(m[3] ?? 0);
  const total = hours * 60 + minutes + Math.round(seconds / 60);
  return total > 0 ? total : null;
}

function parseNumericContent(value: unknown): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const text = String(value).trim().toLowerCase();
  const n = Number(text.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : undefined;
}

function parseSodiumMg(value: unknown): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const text = String(value).trim().toLowerCase();
  const n = Number(text.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n)) return undefined;
  if (text.includes('mg')) return Math.round(n);
  if (text.includes('g')) return Math.round(n * 1000);
  return Math.round(n);
}

function normalizeDifficulty(value: unknown): Difficulty {
  if (typeof value !== 'string') return null;
  const key = normalizeText(value).toLowerCase();
  if (!key) return null;
  if (key.includes('easy')) return 'easy';
  if (key.includes('medium')) return 'medium';
  if (key.includes('hard') || key.includes('more effort') || key.includes('challeng')) return 'hard';
  return null;
}

function parseIngredientLine(value: string, index: number) {
  const raw = normalizeText(value);
  if (!raw) return null;
  const parsed = parseLeadingQuantityAndUnit(raw);
  const separated = splitIngredientAndNotes(parsed.rest);
  if (!separated?.name) return null;
  let unit = parsed.unit;
  if (unit === 'item' && parsed.quantity >= 10 && /\bbroccoli\b/i.test(separated.name)) {
    unit = 'g';
  }
  if (unit === 'piece' && /\b(thigh|breast|fillet|steak|wing)\b/i.test(separated.name)) {
    unit = 'item';
  }
  return {
    id: `ing-${index + 1}`,
    name: separated.name,
    quantity: Number.isFinite(parsed.quantity) && parsed.quantity > 0 ? parsed.quantity : 1,
    unit,
    notes: separated.notes,
    group: null,
  };
}

function toInstructionShape(lines: string[]) {
  const steps = lines.map((line, index) => ({
    step: index + 1,
    text: line,
    ingredients: [],
    duration: null as number | null,
  }));
  return {
    detailed: steps,
    shortened: steps.map((step) => ({
      step: step.step,
      text: step.text.slice(0, 150),
      ingredients: [],
    })),
  };
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function extractJsonLdRecipe(html: string): Record<string, unknown> | null {
  const $ = loadHtml(html);
  const scripts = $('script[type="application/ld+json"]')
    .toArray()
    .map((node) => $(node).contents().text())
    .filter(Boolean);
  for (const raw of scripts) {
    const parsed = safeJsonParse(raw);
    const candidates = Array.isArray(parsed) ? parsed : [parsed];
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      const obj = candidate as Record<string, unknown>;
      const graph = Array.isArray(obj['@graph']) ? (obj['@graph'] as unknown[]) : null;
      const graphCandidates = graph ?? [obj];
      for (const item of graphCandidates) {
        if (!item || typeof item !== 'object') continue;
        const record = item as Record<string, unknown>;
        const type = record['@type'];
        const types = Array.isArray(type) ? type.map(String) : [String(type ?? '')];
        if (types.some((t) => t.toLowerCase() === 'recipe')) return record;
      }
    }
  }
  return null;
}

function textListFromUnknown(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => normalizeText(String(item ?? ''))).filter(Boolean);
  if (typeof value === 'string') return [normalizeText(value)].filter(Boolean);
  return [];
}

function extractImageCandidates(
  jsonLdRecipe: Record<string, unknown>,
  html: string,
  pageUrl: string
): string[] {
  const out: string[] = [];
  const pushUrl = (value: unknown) => {
    if (typeof value !== 'string') return;
    const raw = normalizeText(value);
    if (!raw) return;
    try {
      const absolute = new URL(raw, pageUrl).toString();
      out.push(absolute);
    } catch {
      // Ignore malformed URLs
    }
  };

  // JSON-LD `image` can be string | object | array of both.
  const readJsonLdImage = (value: unknown) => {
    if (!value) return;
    if (typeof value === 'string') {
      pushUrl(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) readJsonLdImage(item);
      return;
    }
    if (typeof value === 'object') {
      const record = value as Record<string, unknown>;
      pushUrl(record.url);
      pushUrl(record.contentUrl);
      pushUrl(record['@id']);
    }
  };
  readJsonLdImage(jsonLdRecipe.image);

  const $ = loadHtml(html);
  pushUrl($('meta[property="og:image"]').attr('content'));
  pushUrl($('meta[name="twitter:image"]').attr('content'));
  pushUrl($('meta[property="og:image:url"]').attr('content'));
  pushUrl($('meta[itemprop="image"]').attr('content'));

  // Fallback to first large, likely-recipe image.
  const mainImg = $('main img')
    .toArray()
    .map((node) => $(node).attr('src') || $(node).attr('data-src') || '')
    .map((src) => normalizeText(src))
    .find((src) => src.includes('images.immediate.co.uk'));
  pushUrl(mainImg);

  return [...new Set(out)];
}

function extractMethodStepsFallback(html: string): string[] {
  const $ = loadHtml(html);
  const fromDataAttr = $('[data-e2e*="method"], [data-testid*="method"] li, .method li, .recipe-method li')
    .toArray()
    .map((node) => normalizeText($(node).text()))
    .filter((line) => line.length >= 10);
  if (fromDataAttr.length > 0) return fromDataAttr;
  const generic = $('main li')
    .toArray()
    .map((node) => normalizeText($(node).text()))
    .filter((line) => line.length >= 30)
    .slice(0, 30);
  return generic;
}

function mapRecipeFromPage(url: string, html: string): ScrapedRecipe | null {
  const jsonLd = extractJsonLdRecipe(html);
  if (!jsonLd) return null;
  const title = normalizeText(String(jsonLd.name ?? ''));
  if (!title) return null;
  const imageCandidates = extractImageCandidates(jsonLd, html, url);
  const recipeIngredient = textListFromUnknown(jsonLd.recipeIngredient);
  const instructionsRaw = jsonLd.recipeInstructions;
  let instructions: string[] = [];
  if (Array.isArray(instructionsRaw)) {
    for (const item of instructionsRaw) {
      if (typeof item === 'string') {
        const line = normalizeText(item);
        if (line) instructions.push(line);
      } else if (item && typeof item === 'object') {
        const text = normalizeText(String((item as Record<string, unknown>).text ?? ''));
        if (text) instructions.push(text);
      }
    }
  } else if (typeof instructionsRaw === 'string') {
    instructions = instructionsRaw
      .split(/\n+|\.\s+/)
      .map((line) => normalizeText(line))
      .filter((line) => line.length >= 10);
  }
  if (instructions.length === 0) {
    instructions = extractMethodStepsFallback(html);
  }

  const ingredients = recipeIngredient
    .map((line, index) => parseIngredientLine(line, index))
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  if (ingredients.length < 3 || instructions.length === 0) return null;

  const nutrition = (jsonLd.nutrition ?? {}) as Record<string, unknown>;
  const nutritionPerServing = {
    calories: parseNumericContent(nutrition.calories),
    protein: parseNumericContent(nutrition.proteinContent),
    carbs: parseNumericContent(nutrition.carbohydrateContent),
    fat: parseNumericContent(nutrition.fatContent),
    sugarG: parseNumericContent(nutrition.sugarContent),
    fiberG: parseNumericContent(nutrition.fiberContent),
    sodiumMg: parseSodiumMg(nutrition.sodiumContent),
  };

  const description = normalizeText(String(jsonLd.description ?? '')) || null;
  const yields = textListFromUnknown(jsonLd.recipeYield);
  const servings = (() => {
    const direct = parseNumericContent(jsonLd.recipeYield);
    if (direct && direct > 0) return Math.round(direct);
    const fromYield = yields.map((value) => parseNumericContent(value)).find((v) => v && v > 0);
    return fromYield ? Math.round(fromYield) : 4;
  })();

  const prepTime = parseIsoDurationMinutes(jsonLd.prepTime);
  const cookTime = parseIsoDurationMinutes(jsonLd.cookTime);
  const category = textListFromUnknown(jsonLd.recipeCategory)[0] ?? null;
  const cuisine = textListFromUnknown(jsonLd.recipeCuisine)[0] ?? null;
  const keywords = textListFromUnknown(jsonLd.keywords);
  const $ = loadHtml(html);
  const difficultyFallback = normalizeText(
    $('main').text().match(/\b(Easy|Medium|Hard|More effort)\b/i)?.[0] ?? ''
  );
  const difficulty = normalizeDifficulty(String(jsonLd.difficulty ?? difficultyFallback));

  const sourcePath = new URL(url).pathname.replace(/\/+$/, '');
  const sourceId = hashText(`bbc-goodfood|${sourcePath}|${title}`);

  return {
    sourceId,
    sourceUrl: url,
    title,
    description,
    imageUrl: imageCandidates[0] ?? null,
    servings,
    prepTime,
    cookTime,
    difficulty,
    cuisine,
    category,
    nutritionPerServing:
      Object.values(nutritionPerServing).some((v) => v != null) ? nutritionPerServing : undefined,
    ingredients,
    instructions,
    tags: [...new Set(['bbc-goodfood', ...keywords])],
    metadata: {
      scraped_at: new Date().toISOString(),
      source_path: sourcePath,
      recipe_yield_raw: jsonLd.recipeYield ?? null,
      total_time_raw: jsonLd.totalTime ?? null,
    },
  };
}

async function fetchTextWithRetry(url: string, attempts = 4): Promise<string> {
  let lastError: unknown = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      const response = await fetch(url, {
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; WFTRecipeBot/1.0)',
          accept: 'text/html,application/xml;q=0.9,*/*;q=0.8',
        },
      });
      if (!response.ok) {
        if (response.status >= 500 || response.status === 429) {
          throw new Error(`HTTP ${response.status}`);
        }
        throw new Error(`HTTP ${response.status} (non-retryable)`);
      }
      return await response.text();
    } catch (error) {
      lastError = error;
      if (i < attempts) {
        const waitMs = 300 * 2 ** (i - 1);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to fetch URL');
}

function parseSitemapUrls(xml: string): { childSitemaps: string[]; recipeUrls: string[] } {
  const childSitemaps = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g))
    .map((m) => m[1]?.trim())
    .filter((url): url is string => Boolean(url));
  if (xml.includes('<sitemapindex')) {
    return { childSitemaps, recipeUrls: [] };
  }
  const recipeUrls = childSitemaps.filter((url) => /bbcgoodfood\.com\/recipes\//i.test(url));
  return { childSitemaps: [], recipeUrls };
}

async function discoverRecipeUrls(sitemapUrl: string): Promise<string[]> {
  const queue = [sitemapUrl];
  const visited = new Set<string>();
  const recipeUrls = new Set<string>();

  while (queue.length > 0) {
    const url = queue.shift()!;
    if (visited.has(url)) continue;
    visited.add(url);

    const xml = await fetchTextWithRetry(url);
    const parsed = parseSitemapUrls(xml);
    for (const child of parsed.childSitemaps) {
      if (!visited.has(child)) queue.push(child);
    }
    for (const recipeUrl of parsed.recipeUrls) {
      if (/\/recipes\/[a-z0-9-]+\/?$/i.test(new URL(recipeUrl).pathname)) {
        recipeUrls.add(recipeUrl.replace(/\/+$/, ''));
      }
    }
  }

  return Array.from(recipeUrls);
}

async function discoverRecipeUrlsWithFallback(primarySitemapUrl: string): Promise<{
  urls: string[];
  usedSitemapUrl: string;
}> {
  const candidates = [primarySitemapUrl, ...DEFAULT_SITEMAP_CANDIDATES].filter(
    (url, idx, arr) => arr.indexOf(url) === idx
  );
  let lastError: unknown = null;
  for (const candidate of candidates) {
    try {
      const urls = await discoverRecipeUrls(candidate);
      if (urls.length > 0) {
        return { urls, usedSitemapUrl: candidate };
      }
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Could not discover any recipe URLs from known BBC sitemap URLs');
}

async function purgeBbcRecipes(dryRun: boolean): Promise<number> {
  const rows = await sql`
    SELECT COUNT(*)::int AS c
    FROM public.recipes
    WHERE (recipe_data->>'_wftCorpusSource') = ${BBC_SOURCE_TAG}
  `;
  const count = Number((rows[0] as { c?: number } | undefined)?.c ?? 0);
  if (dryRun) return count;
  await sql`
    DELETE FROM public.recipes
    WHERE (recipe_data->>'_wftCorpusSource') = ${BBC_SOURCE_TAG}
  `;
  return count;
}

async function upsertRecipe(recipe: ScrapedRecipe, dryRun: boolean): Promise<'inserted' | 'updated'> {
  if (dryRun) return 'inserted';
  const recipeData = JSON.stringify({
    ingredients: recipe.ingredients,
    instructions: toInstructionShape(recipe.instructions),
    nutrition: {
      perServing: {
        calories: recipe.nutritionPerServing?.calories ?? 0,
        protein: recipe.nutritionPerServing?.protein ?? 0,
        carbs: recipe.nutritionPerServing?.carbs ?? 0,
        fat: recipe.nutritionPerServing?.fat ?? 0,
        sugarG: recipe.nutritionPerServing?.sugarG ?? null,
        fiberG: recipe.nutritionPerServing?.fiberG ?? null,
        sodiumMg: recipe.nutritionPerServing?.sodiumMg ?? null,
      },
      meta: {
        source: 'scraped-jsonld',
        confidence: 'medium',
        method: 'bbc-sitemap-scrape',
      },
    },
    dietary_flags: {},
    tags: recipe.tags,
    _wftSourceMeta: recipe.metadata,
    _wftCorpus: ACTIVE_CORPUS_TAG,
    _wftCorpusSource: BBC_SOURCE_TAG,
    _wftCorpusRole: 'primary',
  });

  const rows = await sql`
    INSERT INTO public.recipes (
      user_id,
      title,
      description,
      image_url,
      source_url,
      base_servings,
      prep_time,
      cook_time,
      difficulty,
      cuisine,
      category,
      recipe_data,
      source_provider,
      source_id
    )
    VALUES (
      NULL,
      ${recipe.title},
      ${recipe.description},
      ${recipe.imageUrl},
      ${recipe.sourceUrl},
      ${recipe.servings},
      ${recipe.prepTime},
      ${recipe.cookTime},
      ${recipe.difficulty},
      ${recipe.cuisine},
      ${recipe.category},
      ${recipeData}::jsonb,
      ${ACTIVE_SOURCE_PROVIDER},
      ${recipe.sourceId}
    )
    ON CONFLICT (source_provider, source_id) WHERE source_id IS NOT NULL
    DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      image_url = EXCLUDED.image_url,
      source_url = EXCLUDED.source_url,
      base_servings = EXCLUDED.base_servings,
      prep_time = EXCLUDED.prep_time,
      cook_time = EXCLUDED.cook_time,
      difficulty = EXCLUDED.difficulty,
      cuisine = EXCLUDED.cuisine,
      category = EXCLUDED.category,
      recipe_data = EXCLUDED.recipe_data,
      updated_at = NOW()
    RETURNING (xmax = 0) AS was_inserted
  `;

  return (rows[0] as { was_inserted?: boolean } | undefined)?.was_inserted ? 'inserted' : 'updated';
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await loadIngredientCatalogFromDb();
  const discovered =
    options.urls.length > 0
      ? { urls: options.urls, usedSitemapUrl: '(explicit --url list)' }
      : await discoverRecipeUrlsWithFallback(options.sitemapUrl);
  const discoveredUrls = discovered.urls;
  const selectedBase = discoveredUrls.slice(options.offset);
  const selected = options.limit ? selectedBase.slice(0, options.limit) : selectedBase;

  const purgedCount = options.purgeBeforeImport ? await purgeBbcRecipes(options.dryRun) : 0;

  console.log(
    JSON.stringify(
      {
        started: true,
        dryRun: options.dryRun,
        sitemapUrl: discovered.usedSitemapUrl,
        discoveredUrls: discoveredUrls.length,
        selectedUrls: selected.length,
        purgeBeforeImport: options.purgeBeforeImport,
        purgedCount,
        progressEvery: options.progressEvery,
      },
      null,
      2
    )
  );

  let processed = 0;
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const startedAt = Date.now();

  for (const url of selected) {
    processed++;
    try {
      const html = await fetchTextWithRetry(url);
      const recipe = mapRecipeFromPage(url, html);
      if (!recipe) {
        skipped++;
      } else {
        const result = await upsertRecipe(recipe, options.dryRun);
        if (result === 'inserted') inserted++;
        else updated++;
      }
    } catch {
      failed++;
    }

    if (processed % options.progressEvery === 0 || processed === selected.length) {
      const elapsedMs = Date.now() - startedAt;
      const ratePerSec = elapsedMs > 0 ? Number(((processed * 1000) / elapsedMs).toFixed(2)) : 0;
      const remaining = Math.max(0, selected.length - processed);
      const etaSec = ratePerSec > 0 ? Math.round(remaining / ratePerSec) : null;
      console.log(
        JSON.stringify(
          {
            progress: true,
            processed,
            total: selected.length,
            inserted,
            updated,
            skipped,
            failed,
            ratePerSec,
            etaSec,
          },
          null,
          2
        )
      );
    }
  }

  console.log(
    JSON.stringify(
      {
        finished: true,
        dryRun: options.dryRun,
        discoveredUrls: discoveredUrls.length,
        selectedUrls: selected.length,
        purgeBeforeImport: options.purgeBeforeImport,
        purgedCount,
        inserted,
        updated,
        skipped,
        failed,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

