import './load-env';

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sql } from '../lib/db';

type ImportOptions = {
  csvPath: string;
  bbcPath: string;
  limit?: number;
  progressEvery: number;
  archiveOnly: boolean;
  purgeAllExisting: boolean;
  dryRun: boolean;
};

type NormalizedRecipe = {
  source: 'epicurious-13k' | 'bbc-goodfood';
  sourceId: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  servings: number;
  prepTime: number | null;
  cookTime: number | null;
  difficulty: 'easy' | 'medium' | 'hard' | null;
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
  dietaryFlags?: Partial<Record<string, boolean>>;
  tags?: string[];
  metadata?: Record<string, unknown>;
  ingredients: Array<{
    id: string;
    name: string;
    quantity: number;
    unit: string;
    notes: string | null;
    group: string | null;
  }>;
  instructions: string[];
};

const ACTIVE_SOURCE_PROVIDER = 'recipeitems';
const ACTIVE_CORPUS_TAG = 'recipeitems-latest';
const ARCHIVE_CORPUS_TAG = 'recipeitems-archived-2026-04';
const WIDER_DB_SOURCE_TAG = 'wider-database';

const UNICODE_FRACTIONS: Record<string, string> = {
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
  ounce: 'oz',
  ounces: 'oz',
  lb: 'lb',
  lbs: 'lb',
  pound: 'lb',
  pounds: 'lb',
  clove: 'clove',
  cloves: 'clove',
  pinch: 'pinch',
  dash: 'dash',
  can: 'can',
  cans: 'can',
};

function parseArgs(argv: string[]): ImportOptions {
  const options: ImportOptions = {
    csvPath: path.resolve(process.cwd(), 'data/recipes/13k-recipes.csv'),
    bbcPath: path.resolve(process.cwd(), 'data/recipes/old_bbc_goodfood_dataset.json'),
    archiveOnly: false,
    purgeAllExisting: false,
    progressEvery: 250,
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--csv':
        if (!next) throw new Error('--csv requires a path');
        options.csvPath = path.resolve(process.cwd(), next);
        i++;
        break;
      case '--bbc':
        if (!next) throw new Error('--bbc requires a path');
        options.bbcPath = path.resolve(process.cwd(), next);
        i++;
        break;
      case '--limit':
        if (!next) throw new Error('--limit requires a number');
        options.limit = Math.max(1, Number(next));
        i++;
        break;
      case '--progress-every':
        if (!next) throw new Error('--progress-every requires a number');
        options.progressEvery = Math.max(1, Number(next));
        i++;
        break;
      case '--archive-only':
        options.archiveOnly = true;
        break;
      case '--purge-all-existing':
        options.purgeAllExisting = true;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--help':
        console.log(`Usage: npm run recipes:rework-corpus -- [options]

Archives currently active corpus rows and imports reworked recipes from:
- data/recipes/13k-recipes.csv
- data/recipes/old_bbc_goodfood_dataset.json

Options:
  --csv <path>        Path to 13k CSV input
  --bbc <path>        Path to old BBC dataset input
  --limit <n>         Only process first n combined records
  --progress-every <n>
                      Print progress checkpoint every n processed rows
  --purge-all-existing
                      Delete all rows in public.recipes before import (destructive)
  --archive-only      Archive active corpus rows and stop
  --dry-run           Parse + normalize only (no DB writes)
  --help              Show this message`);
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

function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function normalizeQuantityToken(value: string): string {
  let next = value.trim();
  for (const [symbol, replacement] of Object.entries(UNICODE_FRACTIONS)) {
    next = next.replaceAll(symbol, replacement);
  }
  next = next.replace(/(\d)-(\d+\/\d+)/g, '$1 $2');
  return next;
}

function parseFraction(value: string): number | null {
  if (value.includes('/')) {
    const [a, b] = value.split('/');
    const an = Number(a);
    const bn = Number(b);
    if (Number.isFinite(an) && Number.isFinite(bn) && bn !== 0) return an / bn;
    return null;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseLeadingQuantity(value: string): { quantity: number | null; rest: string } {
  const normalized = normalizeQuantityToken(value);
  const mixedMatch = normalized.match(/^(\d+)\s+(\d+\/\d+)\s+(.*)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const fraction = parseFraction(mixedMatch[2]);
    return {
      quantity: Number.isFinite(whole) && fraction != null ? whole + fraction : null,
      rest: mixedMatch[3],
    };
  }
  const singleMatch = normalized.match(/^(\d+(?:\.\d+)?|\d+\/\d+)\s+(.*)$/);
  if (singleMatch) {
    return {
      quantity: parseFraction(singleMatch[1]),
      rest: singleMatch[2],
    };
  }
  return { quantity: null, rest: normalized };
}

function toPythonishObject(line: string): Record<string, unknown> | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    const jsLike = trimmed
      .replace(/\bNone\b/g, 'null')
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false');
    const parsed = Function(`"use strict"; return (${jsLike});`)() as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parsePythonListString(value: string | undefined | null): string[] {
  if (!value) return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  try {
    const parsed = Function(
      `"use strict"; return (${trimmed.replace(/\bNone\b/g, 'null').replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false')});`
    )() as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => (typeof item === 'string' ? normalizeText(decodeHtmlEntities(item)) : ''))
        .filter(Boolean);
    }
  } catch {
    // fall through to regex extraction
  }
  return Array.from(trimmed.matchAll(/'([^']+)'/g))
    .map((match) => normalizeText(decodeHtmlEntities(match[1] ?? '')))
    .filter(Boolean);
}

function parseIngredientLine(value: string, index: number) {
  const raw = normalizeText(value);
  if (!raw) return null;
  const { quantity, rest } = parseLeadingQuantity(raw);
  const tokens = rest.split(/\s+/).filter(Boolean);
  let unit = 'item';
  let nameStart = 0;
  if (tokens[0]) {
    const key = tokens[0].toLowerCase();
    if (UNIT_ALIASES[key]) {
      unit = UNIT_ALIASES[key];
      nameStart = 1;
    }
  }
  const name = normalizeText(tokens.slice(nameStart).join(' '));
  if (!name) return null;
  return {
    id: `ing-${index + 1}`,
    name,
    quantity: quantity ?? 1,
    unit,
    notes: null,
    group: null,
  };
}

function parseInstructions(value: string | null | undefined): string[] {
  if (!value) return [];
  const decoded = decodeHtmlEntities(value).replace(/\r/g, '\n');
  const byLine = decoded
    .split(/\n+/)
    .map((line) => normalizeText(line))
    .filter((line) => line.length >= 10);
  if (byLine.length > 0) return byLine;
  return decoded
    .split(/\.\s+/)
    .map((line) => normalizeText(line))
    .filter((line) => line.length >= 10);
}

function parseNutritionInfo(lines: string[]): NormalizedRecipe['nutritionPerServing'] {
  if (!Array.isArray(lines) || lines.length === 0) return undefined;
  const out: NonNullable<NormalizedRecipe['nutritionPerServing']> = {};
  for (const line of lines) {
    const text = normalizeText(String(line ?? '').toLowerCase());
    if (!text) continue;
    const kcal = text.match(/(\d+(?:\.\d+)?)\s*(kcal|calories)/i);
    if (kcal) out.calories = Math.round(Number(kcal[1]));
    const protein = text.match(/protein\s+(\d+(?:\.\d+)?)\s*g/i);
    if (protein) out.protein = Number(protein[1]);
    const carbs = text.match(/carbohydrate[s]?\s+(\d+(?:\.\d+)?)\s*g/i);
    if (carbs) out.carbs = Number(carbs[1]);
    const fat = text.match(/(^|\s)fat\s+(\d+(?:\.\d+)?)\s*g/i);
    if (fat) out.fat = Number(fat[2]);
    const sugar = text.match(/sugar[s]?\s+(\d+(?:\.\d+)?)\s*g/i);
    if (sugar) out.sugarG = Number(sugar[1]);
    const fiber = text.match(/fibre|fiber/i)
      ? text.match(/(\d+(?:\.\d+)?)\s*g/i)
      : null;
    if (fiber) out.fiberG = Number(fiber[1]);
    const salt = text.match(/salt\s+(\d+(?:\.\d+)?)\s*g/i);
    if (salt) {
      // Approx conversion: sodium ~= salt * 0.393 * 1000 mg
      out.sodiumMg = Math.round(Number(salt[1]) * 393);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function mapDietTypesToFlags(dietTypes: string[]): Partial<Record<string, boolean>> | undefined {
  if (!Array.isArray(dietTypes) || dietTypes.length === 0) return undefined;
  const flags: Partial<Record<string, boolean>> = {};
  for (const item of dietTypes) {
    const key = normalizeText(item).toLowerCase();
    if (!key) continue;
    if (key.includes('vegetarian')) flags.vegetarian = true;
    if (key.includes('vegan')) flags.vegan = true;
    if (key.includes('dairy')) flags.dairy_free = true;
    if (key.includes('gluten')) flags.gluten_free = true;
    if (key.includes('nut')) flags.nut_free = true;
    if (key.includes('egg')) flags.egg_free = true;
    if (key.includes('pescatarian') || key.includes('fish')) flags.pescatarian = true;
  }
  return Object.keys(flags).length > 0 ? flags : undefined;
}

function normalizeDifficulty(value: unknown): 'easy' | 'medium' | 'hard' | null {
  if (typeof value !== 'string') return null;
  const key = normalizeText(value).toLowerCase();
  if (!key) return null;
  if (key === 'easy') return 'easy';
  if (key === 'medium') return 'medium';
  if (key === 'hard') return 'hard';
  if (key.includes('more effort') || key.includes('advanced') || key.includes('challenge')) {
    return 'hard';
  }
  if (key.includes('simple') || key.includes('quick') || key.includes('beginner')) {
    return 'easy';
  }
  return null;
}

function parseCsv(content: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  const currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (ch === ',' && !inQuotes) {
      currentRow.push(currentCell);
      currentCell = '';
      continue;
    }

    if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      currentRow.push(currentCell);
      rows.push([...currentRow]);
      currentRow.length = 0;
      currentCell = '';
      continue;
    }

    currentCell += ch;
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push([...currentRow]);
  }

  const header = rows[0] ?? [];
  return rows.slice(1).map((cols) => {
    const out: Record<string, string> = {};
    for (let i = 0; i < header.length; i++) {
      out[header[i] ?? `col_${i}`] = cols[i] ?? '';
    }
    return out;
  });
}

function csvToRecipe(row: Record<string, string>): NormalizedRecipe | null {
  const title = normalizeText(row.Title || '');
  if (!title) return null;
  const sourceIdRaw = normalizeText(row.Image_Name || row[''] || title);
  const ingredientLines = parsePythonListString(row.Cleaned_Ingredients || row.Ingredients);
  const ingredients = ingredientLines
    .map((line, index) => parseIngredientLine(line, index))
    .filter((value): value is NonNullable<typeof value> => Boolean(value));
  const instructions = parseInstructions(row.Instructions);
  if (ingredients.length < 3 || instructions.length === 0) return null;
  return {
    source: 'epicurious-13k',
    sourceId: hashText(`epicurious-13k|${sourceIdRaw}|${title}`),
    title,
    description: instructions[0] ? instructions[0].slice(0, 280) : null,
    imageUrl: null,
    sourceUrl: null,
    servings: 4,
    prepTime: null,
    cookTime: null,
    difficulty: null,
    cuisine: null,
    category: null,
    tags: ['epicurious-13k'],
    metadata: {
      image_name: row.Image_Name || null,
      source_dataset: '13k-recipes.csv',
    },
    ingredients,
    instructions,
  };
}

function bbcToRecipe(line: string): NormalizedRecipe | null {
  const root = toPythonishObject(line);
  if (!root) return null;
  const page = (root.page ?? {}) as Record<string, unknown>;
  const recipe = (page.recipe ?? {}) as Record<string, unknown>;
  const article = (page.article ?? {}) as Record<string, unknown>;
  const title = normalizeText(decodeHtmlEntities(String(page.title ?? '')));
  if (!title) return null;

  const ingredientList = Array.isArray(recipe.ingredients)
    ? recipe.ingredients.map((item) => normalizeText(decodeHtmlEntities(String(item ?? ''))))
    : [];
  const ingredients = ingredientList
    .map((lineItem, index) => parseIngredientLine(lineItem, index))
    .filter((value): value is NonNullable<typeof value> => Boolean(value));

  const instructions = parseInstructions(
    typeof article.description === 'string' ? article.description : null
  );
  if (ingredients.length < 3) return null;

  const nutritionLines = Array.isArray(recipe.nutrition_info)
    ? recipe.nutrition_info.map((item) => String(item ?? ''))
    : [];
  const dietTypes = Array.isArray(recipe.diet_types)
    ? recipe.diet_types.map((item) => normalizeText(String(item ?? ''))).filter(Boolean)
    : [];
  const keywords = Array.isArray(recipe.keywords)
    ? recipe.keywords.map((item) => normalizeText(String(item ?? ''))).filter(Boolean)
    : [];
  const descriptionBase =
    article.description ?? (nutritionLines.length > 0 ? nutritionLines.join(', ') : '');
  const description = normalizeText(decodeHtmlEntities(String(descriptionBase || '')));
  const prepTimeRaw = Number(recipe.prep_time);
  const cookTimeRaw = Number(recipe.cooking_time);
  const servingsRaw = Number(recipe.serves);
  const courses = Array.isArray(recipe.courses) ? recipe.courses.map((item) => String(item)) : [];

  return {
    source: 'bbc-goodfood',
    sourceId: hashText(`bbc-goodfood|${String(article.id ?? '')}|${title}`),
    title,
    description: description || null,
    imageUrl: null,
    sourceUrl: `https://www.bbcgoodfood.com/recipes/${String(article.id ?? '')}`,
    servings: Number.isFinite(servingsRaw) && servingsRaw > 0 ? Math.round(servingsRaw) : 4,
    prepTime: Number.isFinite(prepTimeRaw) && prepTimeRaw > 0 ? Math.round(prepTimeRaw / 60) : null,
    cookTime: Number.isFinite(cookTimeRaw) && cookTimeRaw > 0 ? Math.round(cookTimeRaw / 60) : null,
    difficulty: normalizeDifficulty(recipe.skill_level),
    cuisine: typeof recipe.cusine === 'string' ? recipe.cusine : null,
    category: courses[0] ?? null,
    nutritionPerServing: parseNutritionInfo(nutritionLines),
    dietaryFlags: mapDietTypesToFlags(dietTypes),
    tags: [...new Set(['bbc-goodfood', ...keywords])],
    metadata: {
      source_dataset: 'old_bbc_goodfood_dataset.json',
      bbc_article_id: article.id ?? null,
      bbc_author: article.author ?? null,
      bbc_ratings: recipe.ratings ?? null,
      bbc_keywords: keywords,
      bbc_diet_types: dietTypes,
      bbc_courses: courses,
      bbc_nutrition_info_raw: nutritionLines,
      bbc_post_date: recipe.post_dates ?? null,
    },
    ingredients,
    instructions:
      instructions.length > 0
        ? instructions
        : ['Follow the original instructions from the source URL.'],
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

async function archiveActiveCorpus(dryRun: boolean): Promise<number> {
  if (dryRun) {
    const rows = await sql`
      SELECT COUNT(*)::int AS c
      FROM public.recipes
      WHERE source_provider = ${ACTIVE_SOURCE_PROVIDER}
         OR (recipe_data->>'_wftCorpus') = ${ACTIVE_CORPUS_TAG}
    `;
    return Number((rows[0] as { c?: number } | undefined)?.c ?? 0);
  }

  const rows = await sql`
    UPDATE public.recipes
    SET
      recipe_data = jsonb_set(
        jsonb_set(
          jsonb_set(
            COALESCE(recipe_data, '{}'::jsonb),
            '{_wftCorpus}',
            to_jsonb(${ARCHIVE_CORPUS_TAG}::text),
            true
          ),
          '{_wftCorpusRole}',
          to_jsonb('secondary'::text),
          true
        ),
        '{_wftCorpusSource}',
        to_jsonb(${WIDER_DB_SOURCE_TAG}::text),
        true
      ),
      updated_at = NOW()
    WHERE source_provider = ${ACTIVE_SOURCE_PROVIDER}
       OR (recipe_data->>'_wftCorpus') = ${ACTIVE_CORPUS_TAG}
    RETURNING id
  `;
  return rows.length;
}

async function purgeAllRecipes(dryRun: boolean): Promise<number> {
  const rows = await sql`SELECT COUNT(*)::int AS c FROM public.recipes`;
  const count = Number((rows[0] as { c?: number } | undefined)?.c ?? 0);
  if (dryRun) return count;
  await sql`TRUNCATE TABLE public.recipes RESTART IDENTITY CASCADE`;
  return count;
}

async function upsertRecipe(recipe: NormalizedRecipe, dryRun: boolean): Promise<'inserted' | 'updated'> {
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
        source: 'external-provider',
        confidence: recipe.source === 'bbc-goodfood' ? 'medium' : 'low',
        method: 'mixed',
      },
    },
    dietary_flags: recipe.dietaryFlags ?? {},
    tags: recipe.tags ?? [],
    ...(recipe.metadata ? { _wftSourceMeta: recipe.metadata } : {}),
    _wftCorpus: ACTIVE_CORPUS_TAG,
    _wftCorpusSource: recipe.source,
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

function readCsvRecipes(filePath: string): NormalizedRecipe[] {
  const content = readFileSync(filePath, 'utf8');
  const rows = parseCsv(content);
  return rows.map(csvToRecipe).filter((value): value is NormalizedRecipe => Boolean(value));
}

function readBbcRecipes(filePath: string): NormalizedRecipe[] {
  const content = readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
  return lines.map(bbcToRecipe).filter((value): value is NormalizedRecipe => Boolean(value));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const purgedCount = options.purgeAllExisting
    ? await purgeAllRecipes(options.dryRun)
    : 0;
  const archivedCount =
    options.purgeAllExisting ? 0 : await archiveActiveCorpus(options.dryRun);
  if (options.archiveOnly) {
    console.log(
      JSON.stringify(
        {
          finished: true,
          archiveOnly: true,
          archivedCount,
          purgedCount,
        },
        null,
        2
      )
    );
    return;
  }

  const csvRecipes = readCsvRecipes(options.csvPath);
  const bbcRecipes = readBbcRecipes(options.bbcPath);
  const combined = [...csvRecipes, ...bbcRecipes];
  const limited =
    options.limit && options.limit > 0 ? combined.slice(0, Math.min(options.limit, combined.length)) : combined;

  const startedAt = Date.now();
  console.log(
    JSON.stringify(
      {
        started: true,
        dryRun: options.dryRun,
        purgeAllExisting: options.purgeAllExisting,
        purgedCount,
        archivedCount,
        csvParsed: csvRecipes.length,
        bbcParsed: bbcRecipes.length,
        totalSelected: limited.length,
        progressEvery: options.progressEvery,
      },
      null,
      2
    )
  );

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let processed = 0;
  for (const recipe of limited) {
    processed++;
    if (!recipe.title || recipe.ingredients.length < 3 || recipe.instructions.length === 0) {
      skipped++;
    } else {
      const result = await upsertRecipe(recipe, options.dryRun);
      if (result === 'inserted') inserted++;
      else updated++;
    }

    if (processed % options.progressEvery === 0 || processed === limited.length) {
      const elapsedMs = Date.now() - startedAt;
      const ratePerSec = elapsedMs > 0 ? Number(((processed * 1000) / elapsedMs).toFixed(2)) : 0;
      const remaining = Math.max(0, limited.length - processed);
      const etaSec = ratePerSec > 0 ? Math.round(remaining / ratePerSec) : null;
      console.log(
        JSON.stringify(
          {
            progress: true,
            processed,
            total: limited.length,
            inserted,
            updated,
            skipped,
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
        purgeAllExisting: options.purgeAllExisting,
        purgedCount,
        archivedCount,
        csvParsed: csvRecipes.length,
        bbcParsed: bbcRecipes.length,
        totalSelected: limited.length,
        inserted,
        updated,
        skipped,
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

