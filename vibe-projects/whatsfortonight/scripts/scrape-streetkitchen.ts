import './load-env';

import { createHash } from 'node:crypto';
import { load as loadHtml } from 'cheerio';
import { sql } from '../lib/db';

type Difficulty = 'easy' | 'medium' | 'hard' | null;

type ScrapeOptions = {
  urls: string[];
  dryRun: boolean;
  limit: number | null;
  debug: boolean;
};

type IngredientCatalogRow = {
  ingredient_id: string;
  ingredient_name: string;
  alias: string | null;
};

type AliasEntry = {
  canonical: string;
  alias: string;
};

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
  ingredients: Array<{
    id: string;
    name: string;
    name_hu?: string | null;
    name_alias?: string | null;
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
const STREETKITCHEN_SOURCE_TAG = 'streetkitchen';
const STREETKITCHEN_BASE = 'https://streetkitchen.hu';
const STREETKITCHEN_RECIPES_ROOT = `${STREETKITCHEN_BASE}/receptek`;

const UNIT_ALIASES: Record<string, string> = {
  g: 'g',
  gr: 'g',
  dkg: 'dkg',
  kg: 'kg',
  ml: 'ml',
  dl: 'dl',
  l: 'l',
  tsp: 'tsp',
  tk: 'tsp',
  teaspoon: 'tsp',
  tbsp: 'tbsp',
  ek: 'tbsp',
  tablespoon: 'tbsp',
  cup: 'cup',
  cups: 'cup',
  db: 'piece',
  darab: 'piece',
  piece: 'piece',
  pieces: 'piece',
  ág: 'piece',
  ag: 'piece',
  marék: 'handful',
  marek: 'handful',
  csipet: 'pinch',
  pinch: 'pinch',
};

function parseArgs(argv: string[]): ScrapeOptions {
  const options: ScrapeOptions = {
    urls: [],
    dryRun: false,
    limit: null,
    debug: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--url':
        if (!next) throw new Error('--url requires a value');
        options.urls.push(next.replace(/\/+$/, ''));
        i++;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--debug':
        options.debug = true;
        break;
      case '--limit': {
        if (!next) throw new Error('--limit requires a value');
        const parsed = Number.parseInt(next, 10);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new Error('--limit must be a positive integer');
        }
        options.limit = parsed;
        i++;
        break;
      }
      case '--help':
        console.log(`Usage: npm run recipes:scrape-streetkitchen -- [options]

Options:
  --url <url>      Street Kitchen recipe URL (repeatable)
  --dry-run        Parse only; skip DB writes
  --limit <n>      Process only the first n discovered recipes
  --debug          Print extracted ingredient/instruction details
  --help           Show help
`);
        process.exit(0);
      default:
        break;
    }
  }

  if (options.urls.length === 0) {
    options.urls.push(STREETKITCHEN_RECIPES_ROOT);
  }
  return options;
}

function normalizeStreetKitchenUrl(value: string): string | null {
  try {
    const url = new URL(value, STREETKITCHEN_BASE);
    if (url.hostname !== new URL(STREETKITCHEN_BASE).hostname) return null;
    url.hash = '';
    url.search = '';
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    return url.toString();
  } catch {
    return null;
  }
}

function isStreetKitchenRecipeUrl(value: string): boolean {
  const normalized = normalizeStreetKitchenUrl(value);
  if (!normalized) return false;
  const path = new URL(normalized).pathname.replace(/\/+$/, '');
  const rootPath = new URL(STREETKITCHEN_RECIPES_ROOT).pathname.replace(/\/+$/, '');
  return path.startsWith(`${rootPath}/`) && path.split('/').length > rootPath.split('/').length;
}

function isStreetKitchenListingUrl(value: string): boolean {
  const normalized = normalizeStreetKitchenUrl(value);
  if (!normalized) return false;
  const path = new URL(normalized).pathname.replace(/\/+$/, '');
  const rootPath = new URL(STREETKITCHEN_RECIPES_ROOT).pathname.replace(/\/+$/, '');
  return path === rootPath || path.includes(`${rootPath}/oldal/`) || path.includes(`${rootPath}/page/`);
}

function extractRecipeLinksFromHtml(html: string): string[] {
  const $ = loadHtml(html);
  const found = new Set<string>();
  $('a[href]').each((_, node) => {
    const rawHref = $(node).attr('href');
    if (!rawHref) return;
    const normalized = normalizeStreetKitchenUrl(rawHref);
    if (normalized && isStreetKitchenRecipeUrl(normalized)) {
      found.add(normalized);
    }
  });
  return Array.from(found);
}

function buildListingPaginationCandidates(seedUrl: string): string[] {
  const normalized = normalizeStreetKitchenUrl(seedUrl) ?? STREETKITCHEN_RECIPES_ROOT;
  const rootPath = new URL(STREETKITCHEN_RECIPES_ROOT).pathname.replace(/\/+$/, '');
  const seedPath = new URL(normalized).pathname.replace(/\/+$/, '');
  const basePath = seedPath.startsWith(rootPath) ? seedPath : rootPath;
  const urls = [normalized];
  for (let i = 2; i <= 250; i++) {
    urls.push(`${STREETKITCHEN_BASE}${basePath}/oldal/${i}`);
    urls.push(`${STREETKITCHEN_BASE}${basePath}/page/${i}`);
  }
  return urls;
}

function extractLocTags(xml: string): string[] {
  return Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/gi))
    .map((m) => normalizeText(m[1] ?? ''))
    .filter(Boolean);
}

async function discoverStreetKitchenRecipeUrlsFromSitemap(): Promise<string[]> {
  const seen = new Set<string>();
  const sitemapIndexUrl = `${STREETKITCHEN_BASE}/sitemap.xml`;
  const sitemapIndexXml = await fetchTextWithRetry(sitemapIndexUrl, 2);
  const sitemapUrls = extractLocTags(sitemapIndexXml).filter((url) => url.includes('sitemap'));
  for (const sitemapUrl of sitemapUrls) {
    try {
      const xml = await fetchTextWithRetry(sitemapUrl, 2);
      for (const url of extractLocTags(xml)) {
        const normalized = normalizeStreetKitchenUrl(url);
        if (!normalized) continue;
        if (isStreetKitchenRecipeUrl(normalized) && !isStreetKitchenListingUrl(normalized)) {
          seen.add(normalized);
        }
      }
    } catch {
      continue;
    }
  }
  return Array.from(seen);
}

async function discoverStreetKitchenRecipeUrls(seedUrls: string[]): Promise<string[]> {
  const recipes = new Set<string>();
  const listingCandidates = new Set<string>();

  for (const input of seedUrls) {
    const normalized = normalizeStreetKitchenUrl(input);
    if (!normalized) continue;
    if (isStreetKitchenRecipeUrl(normalized) && !isStreetKitchenListingUrl(normalized)) {
      recipes.add(normalized);
      continue;
    }
    for (const candidate of buildListingPaginationCandidates(normalized)) {
      listingCandidates.add(candidate);
    }
  }

  // Direct URL mode: when inputs are concrete recipe links, skip sitemap/listing discovery.
  if (recipes.size > 0 && listingCandidates.size === 0) {
    return Array.from(recipes);
  }

  try {
    const sitemapUrls = await discoverStreetKitchenRecipeUrlsFromSitemap();
    if (sitemapUrls.length > 0) {
      sitemapUrls.forEach((url) => recipes.add(url));
      console.log(`[discover] sitemap provided ${sitemapUrls.length} recipe URLs`);
      return Array.from(recipes);
    }
  } catch {
    console.log('[discover] sitemap unavailable, falling back to listing pagination');
  }

  const candidates = Array.from(listingCandidates);
  if (candidates.length > 0) {
    console.log(
      `[discover] scanning ${candidates.length} listing pages from ${seedUrls.length} seed url(s)`
    );
  }

  let consecutiveEmptyPages = 0;
  let pageIndex = 0;
  for (const listingUrl of candidates) {
    pageIndex++;
    try {
      const html = await fetchTextWithRetry(listingUrl, 2);
      const links = extractRecipeLinksFromHtml(html);
      if (links.length === 0) {
        consecutiveEmptyPages++;
        if (consecutiveEmptyPages >= 12) break;
      } else {
        consecutiveEmptyPages = 0;
        links.forEach((link) => recipes.add(link));
      }
      if (pageIndex === 1 || pageIndex % 50 === 0) {
        console.log(
          `[discover] checked ${pageIndex}/${candidates.length} pages, found ${recipes.size} unique recipes`
        );
      }
    } catch {
      // Ignore listing errors and continue probing additional pages.
      continue;
    }
  }

  return Array.from(recipes);
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function normalizeLookupKey(value: string): string {
  return normalizeText(value).toLowerCase().replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
}

function hashText(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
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

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function textListFromUnknown(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => normalizeText(String(item ?? ''))).filter(Boolean);
  if (typeof value === 'string') return [normalizeText(value)].filter(Boolean);
  return [];
}

function parseQuantity(raw: string): number {
  const text = raw.replace(',', '.').trim();
  if (!text) return 1;
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
  const range = text.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
  if (range) {
    const min = Number(range[1]);
    const max = Number(range[2]);
    return Number.isFinite(min) && Number.isFinite(max) ? Number(((min + max) / 2).toFixed(2)) : 1;
  }
  const fraction = text.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (fraction) {
    const num = Number(fraction[1]);
    const den = Number(fraction[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
  }
  return 1;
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

function extractMethodStepsFallback(html: string): string[] {
  const $ = loadHtml(html);
  const direct = $('[itemprop="recipeInstructions"] li, .wprm-recipe-instruction-text, .entry-content li')
    .toArray()
    .map((node) => normalizeText($(node).text()))
    .filter((line) => line.length >= 8);
  return direct.slice(0, 40);
}

function extractStreetKitchenTextSections(html: string): {
  title: string | null;
  description: string | null;
  ingredients: string[];
  instructions: string[];
  imageUrl: string | null;
} {
  const $ = loadHtml(html);
  const title =
    normalizeText($('meta[property="og:title"]').attr('content') || '') ||
    normalizeText($('h1').first().text()) ||
    null;
  const description =
    normalizeText($('meta[property="og:description"]').attr('content') || '') ||
    normalizeText($('meta[name="description"]').attr('content') || '') ||
    null;
  const imageUrl =
    normalizeText($('meta[property="og:image"]').attr('content') || '') ||
    normalizeText($('meta[name="twitter:image"]').attr('content') || '') ||
    null;

  const lines = $('main')
    .text()
    .split(/\r?\n/)
    .flatMap((line) =>
      normalizeText(line)
        .replace(/(Hozzávalók|Elkészítés|Értékelések)/gi, '\n$1\n')
        .split('\n')
    )
    .map((line) => normalizeText(line))
    .filter(Boolean);

  const ingredientsStart = lines.findIndex((line) => line.toLowerCase() === 'hozzávalók');
  const instructionsStart = lines.findIndex((line) => line.toLowerCase() === 'elkészítés');
  const ingredientsBlock =
    ingredientsStart >= 0 && instructionsStart > ingredientsStart
      ? lines.slice(ingredientsStart + 1, instructionsStart)
      : [];
  const instructionsBlock =
    instructionsStart >= 0
      ? lines.slice(instructionsStart + 1).filter((line) => {
          const normalized = line.toLowerCase();
          if (
            normalized === 'hozzávalók' ||
            normalized.startsWith('címkék') ||
            normalized.startsWith('recept nyomtatása') ||
            normalized.startsWith('hibát találtam') ||
            normalized.startsWith('ha tetszett')
          ) {
            return false;
          }
          return true;
        })
      : [];

  const ingredientLines: string[] = [];
  let pendingAmount: string | null = null;
  for (const line of ingredientsBlock) {
    const normalized = line.toLowerCase();
    if (
      normalized === '---' ||
      normalized.includes('főre') ||
      normalized.includes('bevásárlólistához adás')
    ) {
      continue;
    }
    if (/^\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?(?:\s+[^\s]+)?$/i.test(line)) {
      pendingAmount = line;
      continue;
    }
    if (line.startsWith('(') && ingredientLines.length > 0) {
      ingredientLines[ingredientLines.length - 1] = normalizeText(
        `${ingredientLines[ingredientLines.length - 1]} ${line}`
      );
      continue;
    }
    if (pendingAmount) {
      ingredientLines.push(normalizeText(`${pendingAmount} ${line}`));
      pendingAmount = null;
    } else {
      ingredientLines.push(line);
    }
  }

  const instructions = instructionsBlock
    .filter((line) => line.length >= 20)
    .slice(0, 20);

  return {
    title,
    description,
    ingredients: ingredientLines,
    instructions,
    imageUrl,
  };
}

function extractStreetKitchenContentSnippets(html: string): string[] {
  const snippets: string[] = [];
  for (const key of ['htmlContent', 'preparationHtmlContent', 'introHtmlContent']) {
    const re = new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, 'g');
    for (const match of html.matchAll(re)) {
      const raw = match[1] ?? '';
      if (!raw) continue;
      if (raw.startsWith('$')) {
        const token = raw.slice(1);
        const tokenRe = new RegExp(`${token}:"((?:\\\\.|[^"\\\\])*)"`);
        const tokenMatch = html.match(tokenRe);
        if (tokenMatch?.[1]) {
          snippets.push(decodeJsonString(tokenMatch[1]));
        }
      } else {
        snippets.push(decodeJsonString(raw));
      }
    }
  }
  return snippets;
}

function looksLikePromoLine(line: string): boolean {
  const value = normalizeLookupKey(line);
  return (
    value.includes('facebook') ||
    value.includes('instagram') ||
    value.includes('tiktok') ||
    value.includes('pinterest') ||
    value.includes('viber') ||
    value.includes('videoinkat') ||
    value.includes('exkluziv tartalmakert')
  );
}

function looksLikeIngredientDump(line: string): boolean {
  const key = normalizeLookupKey(line);
  const unitHits = (line.match(/\b(\d+(?:[.,]\d+)?)\s*(g|dkg|kg|ml|dl|l|ek|tk|db|gerezd)\b/gi) ?? []).length;
  return (
    unitHits >= 2 ||
    key.includes(normalizeLookupKey('a krumplihoz')) ||
    key.includes(normalizeLookupKey('a brassóihoz')) ||
    key.includes(normalizeLookupKey('hozzávalók'))
  );
}

function extractSectionsFromSnippet(snippet: string): {
  description: string | null;
  ingredients: string[];
  instructions: string[];
} | null {
  if (!snippet || !snippet.includes('Hozzávalók')) return null;
  const $ = loadHtml(`<main>${snippet}</main>`);
  const heading = $('h3')
    .toArray()
    .map((node) => $(node))
    .find((node) => normalizeLookupKey(node.text()) === normalizeLookupKey('Hozzávalók'));
  if (!heading || heading.length === 0) return null;

  const beforeHeadingText = normalizeText(
    heading
      .prevAll()
      .toArray()
      .map((node) => normalizeText($(node).text()))
      .filter(Boolean)
      .join(' ')
  );
  const description = beforeHeadingText || null;

  const ingredientsRaw: string[] = [];
  let pointer = heading.next();
  while (pointer.length > 0) {
    const text = normalizeText(pointer.text());
    if (normalizeLookupKey(text) === normalizeLookupKey('Elkészítés')) break;
    if (text && !looksLikePromoLine(text) && !normalizeLookupKey(text).includes('bevásárlólistához adás')) {
      ingredientsRaw.push(text);
    }
    pointer = pointer.next();
  }

  const instructionsRaw: string[] = [];
  while (pointer.length > 0 && normalizeLookupKey(pointer.text()) !== normalizeLookupKey('Elkészítés')) {
    pointer = pointer.next();
  }
  pointer = pointer.next();
  while (pointer.length > 0) {
    const text = normalizeText(pointer.text());
    const key = normalizeLookupKey(text);
    if (
      !text ||
      key.startsWith(normalizeLookupKey('Recept nyomtatása')) ||
      key.startsWith(normalizeLookupKey('Hibát találtam')) ||
      key.startsWith(normalizeLookupKey('Ha tetszett'))
    ) {
      break;
    }
    if (!looksLikePromoLine(text)) instructionsRaw.push(text);
    pointer = pointer.next();
  }

  return {
    description,
    ingredients: ingredientsRaw,
    instructions: instructionsRaw,
  };
}

function extractSectionsFromResolvedHtmlContent(htmlContent: string): {
  description: string | null;
  instructions: string[];
} {
  if (!htmlContent) return { description: null, instructions: [] };
  const $ = loadHtml(`<main>${htmlContent}</main>`);
  const heading = $('h3')
    .toArray()
    .map((node) => $(node))
    .find((node) => normalizeLookupKey(node.text()) === normalizeLookupKey('Hozzávalók'));
  const description = heading
    ? normalizeText(
        heading
          .prevAll()
          .toArray()
          .map((node) => normalizeText($(node).text()))
          .filter(Boolean)
          .join(' ')
      ) || null
    : null;

  const instructions: string[] = [];
  const start = $('main')
    .find('*')
    .toArray()
    .find((node) =>
      normalizeLookupKey($(node).text()).includes(normalizeLookupKey('Bevásárlólistához adás'))
    );
  if (!start) return { description, instructions };

  let pointer = $(start).next();
  while (pointer.length > 0) {
    const text = normalizeText(pointer.text());
    const key = normalizeLookupKey(text);
    if (
      !text ||
      key.includes(normalizeLookupKey('Recept nyomtatása')) ||
      key.includes(normalizeLookupKey('Hibát találtam')) ||
      key.includes(normalizeLookupKey('Ha tetszett'))
    ) {
      break;
    }
    if (!looksLikePromoLine(text) && text.length >= 20 && !key.includes(normalizeLookupKey('Hozzávalók'))) {
      instructions.push(text);
    }
    pointer = pointer.next();
  }

  return {
    description,
    instructions: instructions.filter((line, index, arr) => arr.indexOf(line) === index),
  };
}

function extractStreetKitchenStructuredSections(html: string): {
  description: string | null;
  ingredients: string[];
  instructions: string[];
} {
  const payloadIngredients = extractStreetKitchenIngredientsFromPayload(html);
  const $ = loadHtml(html);
  const tokens = $('main')
    .text()
    .replace(/(Hozzávalók|Elkészítés|Értékelések|Bevásárlólistához adás|Recept nyomtatása|Hibát találtam)/gi, '\n$1\n')
    .split(/\r?\n/)
    .map((line) => normalizeText(line))
    .filter(Boolean);

  const ingredientStarts = tokens
    .map((token, index) => ({ token: normalizeLookupKey(token), index }))
    .filter((row) => row.token === normalizeLookupKey('Hozzávalók'))
    .map((row) => row.index);
  const shoppingIndex = tokens.findIndex((token) =>
    normalizeLookupKey(token).includes(normalizeLookupKey('Bevásárlólistához adás'))
  );
  let bestStart = -1;
  let bestInstructionStart = -1;
  let bestScore = -1;
  for (const start of ingredientStarts) {
    if (shoppingIndex > 0 && start >= shoppingIndex) continue;
    const nextInstruction = tokens
      .slice(start + 1)
      .findIndex((token) => normalizeLookupKey(token) === normalizeLookupKey('Elkészítés'));
    if (nextInstruction < 0) continue;
    const instructionIndex = start + 1 + nextInstruction;
    if (shoppingIndex > 0 && instructionIndex >= shoppingIndex) continue;
    const middle = tokens.slice(start + 1, instructionIndex);
    const score = middle.filter((line) => /\d/.test(line) || line.length <= 20).length;
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
      bestInstructionStart = instructionIndex;
    }
  }

  let description: string | null = null;
  let instructions: string[] = [];
  if (bestStart >= 0 && bestInstructionStart > bestStart) {
    const before = tokens
      .slice(Math.max(0, bestStart - 20), bestStart)
      .filter((line) => !looksLikePromoLine(line) && line.length >= 40);
    description = before.length > 0 ? before[before.length - 1] : null;

    const tail = tokens.slice(bestInstructionStart + 1);
    const stop = tail.findIndex((line) => {
      const key = normalizeLookupKey(line);
      return (
        key.includes(normalizeLookupKey('Recept nyomtatása')) ||
        key.includes(normalizeLookupKey('Hibát találtam')) ||
        key.includes(normalizeLookupKey('Címkék, kategóriák')) ||
        key.includes(normalizeLookupKey('Legfrissebb receptek'))
      );
    });
    const rawInstructions = (stop >= 0 ? tail.slice(0, stop) : tail).filter(
      (line) => !looksLikePromoLine(line)
    );
    const startAfterShopping = rawInstructions.findIndex((line) =>
      normalizeLookupKey(line).includes(normalizeLookupKey('Bevásárlólistához adás'))
    );
    const candidateInstructions =
      startAfterShopping >= 0 ? rawInstructions.slice(startAfterShopping + 1) : rawInstructions;
    instructions = candidateInstructions
      .map((line) =>
        line
          .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÖŐÚÜŰ])/)
          .map((part) => normalizeText(part))
          .filter(Boolean)
      )
      .flat()
      .filter((line) => line.length >= 20)
      .filter((line) => !looksLikeIngredientDump(line))
      .filter((line, index, arr) => arr.indexOf(line) === index);
  }

  if (payloadIngredients.length > 0 || instructions.length > 0 || description) {
    return {
      description,
      ingredients: payloadIngredients,
      instructions,
    };
  }

  const snippets = extractStreetKitchenContentSnippets(html);
  for (const snippet of snippets) {
    const parsed = extractSectionsFromSnippet(snippet);
    if (parsed && (parsed.ingredients.length > 0 || parsed.instructions.length > 0 || parsed.description)) {
      return parsed;
    }
  }

  return {
    description: null,
    ingredients: [],
    instructions: [],
  };
}

function toStreetKitchenAmpUrl(url: string): string {
  const normalized = normalizeStreetKitchenUrl(url) ?? url;
  return normalized.endsWith('/amp') ? normalized : `${normalized}/amp`;
}

function decodeJsonString(raw: string): string {
  try {
    return JSON.parse(`"${raw.replace(/"/g, '\\"')}"`);
  } catch {
    return raw
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\"/g, '"')
      .replace(/\\n/g, ' ')
      .replace(/\\\\/g, '\\');
  }
}

function extractEscapedJsonArrayByKey(html: string, key: string): string | null {
  const marker = `\\"${key}\\":[`;
  const start = html.indexOf(marker);
  if (start < 0) return null;
  let i = start + marker.length - 1;
  let inString = false;
  let escaped = false;
  let depth = 0;
  for (; i < html.length; i++) {
    const ch = html[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString && ch === '[') depth++;
    if (!inString && ch === ']') {
      depth--;
      if (depth === 0) {
        const rawArray = html.slice(start + marker.length - 1, i + 1);
        return decodeJsonString(rawArray);
      }
    }
  }
  return null;
}

function extractStreetKitchenIngredientsFromPayload(html: string): string[] {
  const raw = extractEscapedJsonArrayByKey(html, 'ingredients');
  if (!raw) return [];
  const parsed = safeJsonParse(raw);
  if (!Array.isArray(parsed)) return [];
  const lines: string[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (String(row.recipeIngredientType ?? '').toUpperCase() === 'HEADER') continue;
    const name = normalizeText(String(row.ingredientName ?? ''));
    if (!name) continue;
    const unit = normalizeText(String(row.unitName ?? ''));
    const qtyMin = Number(row.quantityMin);
    const qtyMax = Number(row.quantityMax);
    const quantityPart =
      Number.isFinite(qtyMin) && qtyMin > 0
        ? Number.isFinite(qtyMax) && qtyMax > 0 && qtyMax !== qtyMin
          ? `${qtyMin}-${qtyMax}`
          : `${qtyMin}`
        : '';
    const note = normalizeText(String(row.note ?? ''));
    const line = normalizeText(
      [quantityPart, unit, name, note ? `(${note})` : ''].filter(Boolean).join(' ')
    );
    if (line) lines.push(line);
  }
  return lines;
}

function resolveStreetKitchenPayloadToken(html: string, token: string): string | null {
  const tokenRe = new RegExp(`${token}:"((?:\\\\.|[^"\\\\])*)"`);
  const tokenMatch = html.match(tokenRe);
  if (!tokenMatch?.[1]) return null;
  return decodeJsonString(tokenMatch[1]);
}

function extractStreetKitchenHtmlContentFromPayload(html: string): string | null {
  const htmlContentMatch = html.match(/\\"htmlContent\\":\\"((?:\\\\.|[^"\\])*)\\"/);
  const rawValue = htmlContentMatch?.[1];
  if (!rawValue) return null;
  if (rawValue.startsWith('$')) {
    return resolveStreetKitchenPayloadToken(html, rawValue.slice(1));
  }
  return decodeJsonString(rawValue);
}

function extractSlugFromUrl(url: string): string {
  try {
    const path = new URL(url).pathname.replace(/\/+$/, '');
    const parts = path.split('/').filter(Boolean);
    return normalizeText(parts[parts.length - 1] ?? '').toLowerCase();
  } catch {
    return '';
  }
}

function scoreImageCandidate(url: string, slug: string): number {
  const normalized = url.toLowerCase();
  let score = 0;
  if (normalized.includes('streetkitchen-cdn.com')) score += 2;
  if (/\.(webp|jpg|jpeg|png)(?:$|\?)/i.test(normalized)) score += 2;
  if (normalized.includes('-large')) score += 2;
  if (slug) {
    const slugParts = slug.split('-').filter((part) => part.length >= 3);
    score += slugParts.reduce((sum, part) => sum + (normalized.includes(part) ? 1 : 0), 0);
  }
  return score;
}

function selectBestImageUrl(candidates: string[], sourceUrl: string): string | null {
  if (candidates.length === 0) return null;
  const slug = extractSlugFromUrl(sourceUrl);
  const deduped = Array.from(
    new Set(
      candidates
        .map((value) => normalizeText(value).replace(/\\\//g, '/'))
        .filter(Boolean)
    )
  );
  if (deduped.length === 0) return null;
  return deduped
    .sort((a, b) => scoreImageCandidate(b, slug) - scoreImageCandidate(a, slug))[0] ?? null;
}

function extractRecipeStringsFromRawHtml(html: string, sourceUrl: string): {
  title: string | null;
  ingredients: string[];
  instructions: string[];
  imageUrl: string | null;
} {
  const titleMatch = html.match(/"name"\s*:\s*"([^"]{3,200})"/i);
  const title = titleMatch ? normalizeText(decodeJsonString(titleMatch[1])) : null;

  const ingredientArrayMatch =
    html.match(/"recipeIngredient"\s*:\s*\[(.*?)\]/is) ??
    html.match(/\\"recipeIngredient\\"\s*:\s*\[(.*?)\]/is);
  const ingredientBlock = ingredientArrayMatch?.[1] ?? '';
  const ingredients = Array.from(ingredientBlock.matchAll(/"((?:\\.|[^"\\])*)"/g))
    .map((m) => normalizeText(decodeJsonString(m[1] ?? '')))
    .filter(Boolean);

  const instructionsObjMatch =
    html.match(/"recipeInstructions"\s*:\s*\[(.*?)\]/is) ??
    html.match(/\\"recipeInstructions\\"\s*:\s*\[(.*?)\]/is);
  const instructionsBlock = instructionsObjMatch?.[1] ?? '';
  const instructionsFromObjects = Array.from(
    instructionsBlock.matchAll(/"text"\s*:\s*"((?:\\.|[^"\\])*)"/g)
  )
    .map((m) => normalizeText(decodeJsonString(m[1] ?? '')))
    .filter((line) => line.length >= 10);
  const instructionsFromEscapedObjects = Array.from(
    instructionsBlock.matchAll(/\\"text\\"\s*:\s*\\"((?:\\\\.|[^"\\])*)\\"/g)
  )
    .map((m) => normalizeText(decodeJsonString((m[1] ?? '').replace(/\\\\/g, '\\'))))
    .filter((line) => line.length >= 10);
  const instructions = [...instructionsFromObjects, ...instructionsFromEscapedObjects];

  const imageCandidates = [
    ...Array.from(html.matchAll(/"image"\s*:\s*"((?:\\.|[^"\\])+?)"/gi)).map((m) => decodeJsonString(m[1] ?? '')),
    ...Array.from(html.matchAll(/\\"image\\"\s*:\s*\\"((?:\\\\.|[^"\\])+?)\\"/gi)).map((m) =>
      decodeJsonString((m[1] ?? '').replace(/\\\\/g, '\\'))
    ),
    ...Array.from(
      html.matchAll(/https:\\\/\\\/production\.streetkitchen-cdn\.com\\\/[^\s"'\\]+?\.(?:webp|jpg|jpeg|png)/gi)
    ).map((m) => m[0]),
    ...Array.from(
      html.matchAll(/https:\/\/production\.streetkitchen-cdn\.com\/[^\s"']+?\.(?:webp|jpg|jpeg|png)/gi)
    ).map((m) => m[0]),
  ];
  const imageUrl = selectBestImageUrl(imageCandidates, sourceUrl);

  return { title, ingredients, instructions, imageUrl };
}

async function loadIngredientAliasEntries(): Promise<AliasEntry[]> {
  const rows = (await sql`
    SELECT
      i.id::text AS ingredient_id,
      i.name AS ingredient_name,
      a.alias
    FROM public.ingredients i
    LEFT JOIN public.ingredient_aliases a
      ON a.ingredient_id = i.id
    WHERE i.name IS NOT NULL
      AND btrim(i.name) <> ''
  `) as IngredientCatalogRow[];

  const out: AliasEntry[] = [];
  for (const row of rows) {
    const canonical = normalizeText(row.ingredient_name);
    if (!canonical) continue;
    out.push({ canonical, alias: canonical });
    if (row.alias) {
      const alias = normalizeText(row.alias);
      if (alias) out.push({ canonical, alias });
    }
  }
  return out;
}

async function loadIngredientAliasEntriesSafe(timeoutMs = 15000): Promise<AliasEntry[]> {
  const timeout = new Promise<AliasEntry[]>((resolve) => {
    setTimeout(() => resolve([]), timeoutMs);
  });
  try {
    return await Promise.race([loadIngredientAliasEntries(), timeout]);
  } catch {
    return [];
  }
}

function findBestAliasMatch(
  text: string,
  aliases: AliasEntry[]
): { canonical: string; matchedAlias: string } | null {
  const key = normalizeLookupKey(text);
  if (!key) return null;
  let best: { canonical: string; matchedAlias: string; score: number } | null = null;
  for (const alias of aliases) {
    const aliasKey = normalizeLookupKey(alias.alias);
    if (!aliasKey) continue;
    const re = new RegExp(`\\b${aliasKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const hit = key.match(re);
    if (!hit) continue;
    const score = aliasKey.length;
    if (!best || score > best.score) {
      best = { canonical: alias.canonical, matchedAlias: hit[0], score };
    }
  }
  return best ? { canonical: best.canonical, matchedAlias: best.matchedAlias } : null;
}

function normalizeParsedUnit(unit: string, quantity: number): { quantity: number; unit: string } {
  if (unit === 'dkg') return { quantity: Number((quantity * 10).toFixed(2)), unit: 'g' };
  if (unit === 'dl') return { quantity: Number((quantity * 100).toFixed(2)), unit: 'ml' };
  return { quantity, unit };
}

function parseHungarianIngredientLine(
  value: string,
  index: number,
  aliases: AliasEntry[]
): {
  id: string;
  name: string;
  name_hu?: string | null;
  name_alias?: string | null;
  quantity: number;
  unit: string;
  notes: string | null;
  group: string | null;
} | null {
  const raw = normalizeText(value);
  if (!raw) return null;

  const parentheticalNotes = Array.from(raw.matchAll(/\(([^)]+)\)/g))
    .map((m) => normalizeText(m[1] ?? ''))
    .filter(Boolean);
  const withoutParentheses = normalizeText(raw.replace(/\([^)]*\)/g, ' '));

  const m = withoutParentheses.match(
    /^(\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?|\d+\s*\/\s*\d+)\s*([A-Za-zÁÉÍÓÖŐÚÜŰáéíóöőúüű]+)?\s*(.+)$/
  );
  let quantity = 1;
  let unit = 'piece';
  let rest = withoutParentheses;
  const noteParts: string[] = [...parentheticalNotes];
  if (m) {
    quantity = parseQuantity(m[1]);
    const maybeUnit = normalizeText(m[2] ?? '').toLowerCase();
    unit = maybeUnit ? UNIT_ALIASES[maybeUnit] ?? 'piece' : 'piece';
    if (maybeUnit && (unit === 'piece' || unit === 'item')) {
      noteParts.push(maybeUnit);
    }
    rest = normalizeText(m[3] ?? '');
  }

  const leadingDescriptorMatch = rest.match(
    /^(közepes|kicsi|kis|nagy|fél|friss|szárított|apró|aprított)\s+(.+)$/i
  );
  if (leadingDescriptorMatch) {
    noteParts.push(normalizeText(leadingDescriptorMatch[1] ?? ''));
    rest = normalizeText(leadingDescriptorMatch[2] ?? rest);
  }

  const normalized = normalizeParsedUnit(unit, quantity);
  const matched = findBestAliasMatch(rest, aliases);
  if (!matched) {
    return {
      id: `ing-${index + 1}`,
      name: rest,
      name_hu: rest,
      name_alias: null,
      quantity: normalized.quantity,
      unit: normalized.unit === 'item' ? 'piece' : normalized.unit,
      notes: noteParts.length > 0 ? normalizeText(noteParts.join(', ')) : null,
      group: null,
    };
  }

  const escaped = matched.matchedAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const notes = normalizeText(rest.replace(new RegExp(`\\b${escaped}\\b`, 'i'), ' ')) || null;

  return {
    id: `ing-${index + 1}`,
    name: rest,
    name_hu: rest,
    name_alias:
      normalizeLookupKey(matched.canonical) === normalizeLookupKey(rest)
        ? null
        : matched.canonical,
    quantity: normalized.quantity > 0 ? normalized.quantity : 1,
    unit: normalized.unit === 'item' ? 'piece' : normalized.unit,
    notes: normalizeText([notes, ...noteParts].filter(Boolean).join(', ')) || null,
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

function mapRecipeFromPage(
  url: string,
  html: string,
  aliases: AliasEntry[]
): ScrapedRecipe | null {
  const sectionFallback = extractStreetKitchenTextSections(html);
  const structuredSections = extractStreetKitchenStructuredSections(html);
  const rawHtmlFallback = extractRecipeStringsFromRawHtml(html, url);
  const jsonLd = extractJsonLdRecipe(html);
  const title = normalizeText(
    String(jsonLd?.name ?? sectionFallback.title ?? rawHtmlFallback.title ?? '')
  );
  if (!title) return null;

  const description =
    normalizeText(
      String(structuredSections.description ?? jsonLd?.description ?? sectionFallback.description ?? '')
    ) || null;
  const recipeIngredient = [
    ...textListFromUnknown(jsonLd?.recipeIngredient),
    ...structuredSections.ingredients,
    ...rawHtmlFallback.ingredients,
    ...sectionFallback.ingredients,
  ].filter(Boolean);
  const parsedIngredients = recipeIngredient
    .map((line, index) => parseHungarianIngredientLine(line, index, aliases))
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  const ingredients =
    parsedIngredients.length > 0
      ? parsedIngredients
      : [
          {
            id: 'ing-1',
            name: 'Unknown Ingredient',
            name_hu: sectionFallback.ingredients[0] ?? rawHtmlFallback.ingredients[0] ?? null,
            name_alias: null,
            quantity: 1,
            unit: 'item',
            notes: null,
            group: null,
          },
        ];

  const instructionsRaw = jsonLd?.recipeInstructions;
  let instructions: string[] = [];
  if (Array.isArray(instructionsRaw)) {
    for (const item of instructionsRaw) {
      if (typeof item === 'string') {
        const line = normalizeText(item);
        if (line) instructions.push(line);
      } else if (item && typeof item === 'object') {
        const line = normalizeText(String((item as Record<string, unknown>).text ?? ''));
        if (line) instructions.push(line);
      }
    }
  } else if (typeof instructionsRaw === 'string') {
    instructions = instructionsRaw
      .split(/\n+|\.\s+/)
      .map((line) => normalizeText(line))
      .filter((line) => line.length >= 8);
  }
  if (instructions.length === 0) instructions = structuredSections.instructions;
  if (instructions.length === 0) instructions = rawHtmlFallback.instructions;
  if (instructions.length === 0) instructions = sectionFallback.instructions;
  if (instructions.length === 0) instructions = extractMethodStepsFallback(html);
  if (instructions.length === 1 && instructions[0].length > 220) {
    const split = instructions[0]
      .split(/\.\s+(?=[A-ZÁÉÍÓÖŐÚÜŰa-záéíóöőúüű])/)
      .map((line) => normalizeText(line))
      .filter((line) => line.length >= 20);
    if (split.length >= 2) instructions = split;
  }
  if (instructions.length === 0) {
    instructions = ['Kövesd az eredeti recept elkészítési lépéseit a forrás oldalon.'];
  }

  const yields = textListFromUnknown(jsonLd?.recipeYield);
  const yieldDirect = Number(String(jsonLd?.recipeYield ?? '').replace(/[^\d]/g, ''));
  const servings = Number.isFinite(yieldDirect) && yieldDirect > 0
    ? Math.round(yieldDirect)
    : (() => {
        const fromYield = yields
          .map((value) => Number(String(value).replace(/[^\d]/g, '')))
          .find((n) => Number.isFinite(n) && n > 0);
        return fromYield ? Math.round(fromYield) : 4;
      })();

  const prepTime = parseIsoDurationMinutes(jsonLd?.prepTime);
  const cookTime = parseIsoDurationMinutes(jsonLd?.cookTime);
  const category = textListFromUnknown(jsonLd?.recipeCategory)[0] ?? 'Vegetarian';
  const cuisine = textListFromUnknown(jsonLd?.recipeCuisine)[0] ?? 'Hungarian';
  const keywords = textListFromUnknown(jsonLd?.keywords);

  const imageFromJsonLd =
    typeof jsonLd?.image === 'string' ? normalizeText(String(jsonLd.image)) : null;
  const imageUrl =
    imageFromJsonLd ||
    rawHtmlFallback.imageUrl ||
    sectionFallback.imageUrl ||
    null;

  const sourcePath = new URL(url).pathname.replace(/\/+$/, '');
  const sourceId = hashText(`streetkitchen|${sourcePath}|${title}`);

  return {
    sourceId,
    sourceUrl: url,
    title,
    description,
    imageUrl,
    servings,
    prepTime,
    cookTime,
    difficulty: null,
    cuisine,
    category,
    ingredients,
    instructions,
    tags: [...new Set(['streetkitchen', 'third-source', ...keywords])],
    metadata: {
      scraped_at: new Date().toISOString(),
      source_path: sourcePath,
      language: 'hu',
      recipe_yield_raw: jsonLd?.recipeYield ?? null,
      total_time_raw: jsonLd?.totalTime ?? null,
    },
  };
}

function isLowQualityRecipe(recipe: ScrapedRecipe | null): boolean {
  if (!recipe) return true;
  const hasUnknownOnlyIngredient =
    recipe.ingredients.length === 1 &&
    normalizeLookupKey(recipe.ingredients[0]?.name ?? '') === normalizeLookupKey('Unknown Ingredient');
  const hasPlaceholderInstructions =
    recipe.instructions.length <= 1 &&
    recipe.instructions.some((line) => normalizeLookupKey(line).includes('kövesd az eredeti recept'));
  return hasUnknownOnlyIngredient || hasPlaceholderInstructions;
}

async function fetchTextWithRetry(url: string, attempts = 4): Promise<string> {
  let lastError: unknown = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      const response = await fetch(url, {
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; WFTRecipeBot/1.0)',
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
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

async function upsertRecipe(recipe: ScrapedRecipe, dryRun: boolean): Promise<'inserted' | 'updated'> {
  if (dryRun) return 'inserted';
  const recipeData = JSON.stringify({
    ingredients: recipe.ingredients,
    instructions: toInstructionShape(recipe.instructions),
    nutrition: {
      perServing: {
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
      },
      meta: {
        source: 'scraped-jsonld',
        confidence: 'medium',
        method: 'streetkitchen-scrape',
      },
    },
    dietary_flags: {},
    tags: recipe.tags,
    _wftSourceMeta: recipe.metadata,
    _wftCorpus: ACTIVE_CORPUS_TAG,
    _wftCorpusSource: STREETKITCHEN_SOURCE_TAG,
    _wftCorpusRole: 'third-source',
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
  console.log(
    `[start] scrape-streetkitchen dryRun=${options.dryRun} limit=${options.limit ?? 'none'} seeds=${options.urls.length}`
  );
  const aliasEntries = await loadIngredientAliasEntriesSafe();
  console.log(`[start] loaded ${aliasEntries.length} ingredient aliases`);
  const discoveredUrls = await discoverStreetKitchenRecipeUrls(options.urls);
  const candidateUrls = discoveredUrls.length > 0 ? discoveredUrls : options.urls;
  const urlsToProcess =
    options.limit && options.limit > 0 ? candidateUrls.slice(0, options.limit) : candidateUrls;
  console.log(
    `[start] discovered=${discoveredUrls.length} processing=${urlsToProcess.length}`
  );

  let processed = 0;
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const url of urlsToProcess) {
    processed++;
    if (processed === 1 || processed % 50 === 0 || processed === urlsToProcess.length) {
      console.log(`[progress] processing ${processed}/${urlsToProcess.length}`);
    }
    try {
      const html = await fetchTextWithRetry(url);
      let recipe = mapRecipeFromPage(url, html, aliasEntries);
      if (isLowQualityRecipe(recipe)) {
        try {
          const ampUrl = toStreetKitchenAmpUrl(url);
          const ampHtml = await fetchTextWithRetry(ampUrl, 2);
          const ampRecipe = mapRecipeFromPage(url, ampHtml, aliasEntries);
          if (!isLowQualityRecipe(ampRecipe)) {
            recipe = ampRecipe;
            console.log(`[fallback] used AMP parser for ${url}`);
          }
        } catch {
          // Keep primary parse result when AMP fallback is unavailable.
        }
      }
      if (!recipe) {
        skipped++;
      } else {
        if (options.debug) {
          console.log(
            `[debug] ingredients=${recipe.ingredients.length} instructions=${recipe.instructions.length} image=${recipe.imageUrl ?? 'none'}`
          );
          console.log(
            `[debug] first-ingredients=${recipe.ingredients
              .slice(0, 5)
              .map((item) => `${item.name}->${item.name_alias ?? item.name}`)
              .join(' | ')}`
          );
          console.log(
            `[debug] first-instruction=${recipe.instructions[0] ?? 'none'}`
          );
        }
        const result = await upsertRecipe(recipe, options.dryRun);
        console.log(`[result] ${result} ${url}`);
        if (result === 'inserted') inserted++;
        else updated++;
      }
    } catch {
      failed++;
    }
  }

  console.log(
    JSON.stringify(
      {
        finished: true,
        dryRun: options.dryRun,
        inputUrls: options.urls.length,
        discoveredUrls: discoveredUrls.length,
        processed,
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
