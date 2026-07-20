import './load-env';

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdirSync, writeFileSync } from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import { sql } from '../lib/db';
import { RECIPEITEMS_INGREDIENT_CATALOG } from '../lib/ingredients/recipeitems-catalog';
import {
  RECIPEITEMS_CORPUS_DATA_TAG,
  RECIPEITEMS_CORPUS_SOURCE_PROVIDER,
} from '../lib/recipes/recipeitems-corpus';

type RecipeItemRow = {
  _id?: { $oid?: string };
  name?: string;
  ingredients?: string;
  url?: string;
  image?: string;
  cookTime?: string;
  prepTime?: string;
  source?: string;
  recipeYield?: string;
  description?: string;
};

type ImportOptions = {
  filePath: string;
  limit?: number;
  allowUnknownIngredients: boolean;
  reportUnmatchedPath?: string;
  printUnmatchedTop: number;
  reportUnmatchedEvery?: number;
  checkpointMinCount: number;
};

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

const INGREDIENT_CATALOG = RECIPEITEMS_INGREDIENT_CATALOG;

const INGREDIENT_ALIASES: Record<string, string> = {
  courgette: 'Zucchini',
  courgettes: 'Zucchini',
  aubergine: 'Eggplant',
  aubergines: 'Eggplant',
  rocket: 'Arugula',
  scallions: 'Spring Onion',
  scallion: 'Spring Onion',
  springonion: 'Spring Onion',
  'green chillies': 'Green Chili',
  'green chilies': 'Green Chili',
  'agave nectar': 'Agave Nectar',
  'almond extract': 'Almond Extract',
  shallots: 'Shallot',
  onions: 'Onion',
  garlicclove: 'Garlic',
  garliccloves: 'Garlic',
  evoo: 'Extra Virgin Olive Oil',
  'caster sugar': 'Sugar',
  'icing sugar': 'Powdered Sugar',
  'confectioners sugar': 'Powdered Sugar',
  chilli: 'Chili Powder',
  'chilli powder': 'Chili Powder',
  'coriander leaves': 'Cilantro',
  'cilantro leaves': 'Cilantro',
  wholemilk: 'Whole Milk',
  allpurposeflour: 'All-Purpose Flour',
  plainflour: 'All-Purpose Flour',
  breadflour: 'Flour',
  selfraisingflour: 'Flour',
  caster: 'Sugar',
  granulatedsugar: 'Sugar',
  'brown onions': 'Onion',
  'red onions': 'Red Onion',
  'white onions': 'White Onion',
  'rapeseed oil': 'Canola Oil',
  vegetableoil: 'Vegetable Oil',
  oliveoil: 'Olive Oil',
  'extra virgin oliveoil': 'Extra Virgin Olive Oil',
  blackpepper: 'Black Pepper',
  seasalt: 'Sea Salt',
  koshersalt: 'Salt',
  lemons: 'Lemon',
  limes: 'Lime',
  tomatoes: 'Tomato',
  potatoes: 'Potato',
  carrots: 'Carrot',
  mushrooms: 'Mushrooms',
  chickpea: 'Chickpeas',
  garbanzobeans: 'Chickpeas',
  mincedbeef: 'Ground Beef',
  mincedpork: 'Ground Pork',
  mincedturkey: 'Ground Turkey',
  mincedchicken: 'Ground Chicken',
  'spaghetti noodles': 'Spaghetti',
  'penne pasta': 'Penne',
  'fusilli pasta': 'Fusilli',
  'free-range egg': 'Eggs',
  'free-range eggs': 'Eggs',
  'free-range egg yolk': 'Eggs',
  'free-range egg yolks': 'Eggs',
  'free-range egg white': 'Eggs',
  'free-range egg whites': 'Eggs',
  'large free-range egg': 'Eggs',
  'large egg': 'Eggs',
  'large egg yolk': 'Eggs',
  'large egg yolks': 'Eggs',
  'large egg whites': 'Eggs',
  'medium free-range egg': 'Eggs',
  'egg yolk': 'Eggs',
  'egg yolks': 'Eggs',
  'egg white': 'Eggs',
  'egg whites': 'Eggs',
  'vanilla pod': 'Vanilla Bean',
  'vanilla pods': 'Vanilla Bean',
  'vanilla essence': 'Vanilla Extract',
  'bay leaf': 'Bay Leaves',
  'fresh bay leaf': 'Bay Leaves',
  'red chilli': 'Red Chili',
  'red chillies': 'Red Chili',
  'small red chilli': 'Red Chili',
  'green chilli': 'Green Chili',
  'dried chilli': 'Red Chili',
  'red chilli powder': 'Chili Powder',
  'sunflower oil': 'Sunflower Oil',
  'red pepper': 'Red Pepper',
  'red peppers': 'Red Pepper',
  'green pepper': 'Green Pepper',
  'yellow pepper': 'Yellow Pepper',
  gelatine: 'Gelatin',
  'leaves gelatine': 'Gelatin',
  'bicarbonate of soda': 'Baking Soda',
  'sherry vinegar': 'Sherry Vinegar',
  'half-and-half': 'Half-and-half',
  'warm water': 'Water',
  'cold water': 'Water',
  'boiling water': 'Water',
  'mixed spice': 'Mixed Spice',
  'curry powder': 'Curry Powder',
  sucanat: 'Sucanat',
  'ground allspice': 'Allspice',
  allspice: 'Allspice',
  'fresh tarragon': 'Tarragon',
  'chopped fresh tarragon': 'Tarragon',
  tabasco: 'Hot Sauce',
  'groundnut oil': 'Peanut Oil',
  'walnut oil': 'Walnut Oil',
  'fresh chervil': 'Chervil',
  'chopped fresh chervil': 'Chervil',
  'passion fruit': 'Passion Fruit',
  'bouquet garni': 'Bouquet Garni',
  ghee: 'Ghee',
  'greek-style yoghurt': 'Greek Yogurt',
  'ice cubes': 'Ice',
  mirin: 'Mirin',
  'crushed red pepper': 'Red Pepper Flakes',
  'crushed red pepper flakes': 'Red Pepper Flakes',
  'red pepper flakes': 'Red Pepper Flakes',
  'for frying oil': 'Sunflower Oil',
  'for deep frying sunflower oil': 'Sunflower Oil',
  'pecan pieces': 'Pecans',
  'curry leaves': 'Curry Leaves',
  rabbit: 'Rabbit',
  'malt vinegar': 'Malt Vinegar',
  tamarind: 'Tamarind',
  panko: 'Panko Breadcrumbs',
  'instant coffee': 'Instant Coffee',
  'anchovy fillets': 'Anchovies',
  shortening: 'Shortening',
  mackerel: 'Mackerel',
  'pumpkin puree': 'Pumpkin Puree',
  'caraway seeds': 'Caraway Seeds',
  rosewater: 'Rose Water',
  'ground mace': 'Mace',
  'freerange egg': 'Eggs',
  'freerange eggs': 'Eggs',
  'freerange egg yolk': 'Eggs',
  'freerange egg yolks': 'Eggs',
  'freerange egg white': 'Eggs',
  'freerange egg whites': 'Eggs',
  'large freerange egg': 'Eggs',
  'medium freerange egg': 'Eggs',
  'large freerange egg yolk': 'Eggs',
  'large freerange egg yolks': 'Eggs',
  'large freerange egg white': 'Eggs',
  'large freerange egg whites': 'Eggs',
  'greekstyle yoghurt': 'Greek Yogurt',
  'half and half': 'Half-and-half',
  halfandhalf: 'Half-and-half',
  scallops: 'Scallops',
  'tb oil': 'Vegetable Oil',
};

const UNIT_ALIASES: Record<string, string> = {
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  l: 'l',
  litre: 'l',
  litres: 'l',
  liter: 'l',
  liters: 'l',
  tsp: 'tsp',
  tsps: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  tbsp: 'tbsp',
  tbsps: 'tbsp',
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
  whole: 'whole',
  item: 'item',
  items: 'item',
  pinch: 'pinch',
  pinches: 'pinch',
  dash: 'dash',
  dashes: 'dash',
  can: 'can',
  cans: 'can',
  tin: 'can',
  tins: 'can',
  bunch: 'bunch',
  bunches: 'bunch',
  sprig: 'sprig',
  sprigs: 'sprig',
  slice: 'slice',
  slices: 'slice',
};

function parseArgs(argv: string[]): ImportOptions {
  const options: ImportOptions = {
    filePath: path.resolve(
      process.cwd(),
      'data',
      'recipes',
      'recipeitems-latest.json'
    ),
    allowUnknownIngredients: false,
    printUnmatchedTop: 20,
    checkpointMinCount: 25,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--file':
        if (!next) throw new Error('--file requires a path');
        options.filePath = path.resolve(process.cwd(), next);
        i++;
        break;
      case '--limit':
        if (!next) throw new Error('--limit requires a number');
        options.limit = Math.max(1, Number(next));
        i++;
        break;
      case '--report-unmatched':
        if (!next) throw new Error('--report-unmatched requires a path');
        options.reportUnmatchedPath = path.resolve(process.cwd(), next);
        i++;
        break;
      case '--print-unmatched-top':
        if (!next) throw new Error('--print-unmatched-top requires a number');
        options.printUnmatchedTop = Math.max(1, Number(next));
        i++;
        break;
      case '--report-unmatched-every':
        if (!next) throw new Error('--report-unmatched-every requires a number');
        options.reportUnmatchedEvery = Math.max(1, Number(next));
        i++;
        break;
      case '--checkpoint-min-count':
        if (!next) throw new Error('--checkpoint-min-count requires a number');
        options.checkpointMinCount = Math.max(1, Number(next));
        i++;
        break;
      case '--help':
        console.log(`Usage: npm run recipes:import-recipeitems -- [options]

Options:
  --file <path>   Path to line-delimited recipeitems JSON file
  --limit <n>     Process only first n rows
  --allow-unknown-ingredients
                  Keep ingredients not matched to the canonical catalog
  --report-unmatched <path>
                  Write unmatched ingredients with counts as JSON
  --report-unmatched-every <n>
                  Write unmatched checkpoint reports every n processed rows
  --print-unmatched-top <n>
                  Print top n unmatched ingredients in final summary
  --checkpoint-min-count <n>
                  For checkpoint logs, only include unmatched entries with count >= n
  --help          Show this message`);
        process.exit(0);
      case '--allow-unknown-ingredients':
        options.allowUnknownIngredients = true;
        break;
      default:
        break;
    }
  }

  if (options.limit !== undefined && (!Number.isFinite(options.limit) || options.limit <= 0)) {
    throw new Error('--limit must be a positive number');
  }
  return options;
}

function hashText(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
}

function parseYieldToServings(value: string | undefined): number {
  if (!value) return 4;
  const match = value.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 4;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed) || parsed <= 0) return 4;
  return Math.max(1, Math.round(parsed));
}

function parseIsoDurationMinutes(value: string | undefined): number | null {
  if (!value) return null;
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = match[2] ? Number(match[2]) : 0;
  const total = hours * 60 + minutes;
  return total > 0 ? total : null;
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

function normalizeIngredientKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[(),.;]/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeQuantityToken(value: string): string {
  let next = value.trim();
  for (const [symbol, replacement] of Object.entries(UNICODE_FRACTIONS)) {
    next = next.replaceAll(symbol, replacement);
  }
  // "1-1/2" => "1 1/2"
  next = next.replace(/(\d)-(\d+\/\d+)/g, '$1 $2');
  return next;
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

function parseIngredientLine(line: string): {
  quantity: number;
  unit: string;
  name: string;
  notes: string | null;
} | null {
  const raw = normalizeQuantityToken(line).replace(/^\W+/, '').trim();
  if (!raw) return null;
  if (/^[A-Z\s]{3,}$/.test(raw)) return null;
  if (/^_+$/.test(raw)) return null;

  const { quantity, rest } = parseLeadingQuantity(raw);
  const tokens = rest.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;

  let unit = 'item';
  let nameStart = 0;
  const maybeUnit = normalizeIngredientKey(tokens[0]);
  if (UNIT_ALIASES[maybeUnit]) {
    unit = UNIT_ALIASES[maybeUnit];
    nameStart = 1;
  }

  let name = tokens.slice(nameStart).join(' ').trim();
  if (/^(for the )?(filling|topping|icing|crust|cake|dressing|salsa|toppings)$/i.test(name))
    return null;
  if (/^\d+(?:ml|l|g|kg)(?:\/[\dA-Za-z/.-]+)?\s+water$/i.test(name)) {
    name = 'water';
  }

  let notes: string | null = null;
  const commaIndex = name.indexOf(',');
  if (commaIndex > 0) {
    const before = name.slice(0, commaIndex).trim();
    const after = name.slice(commaIndex + 1).trim();
    if (before && after) {
      name = before;
      notes = after;
    }
  }

  if (!notes) {
    const prepMatch = name.match(
      /^(.+?)\s+(beaten(?:\s+to\s+\w+)?|whisked|to serve|for garnish)\b(.*)$/i
    );
    if (prepMatch) {
      const base = prepMatch[1].trim();
      const prep = `${prepMatch[2]}${prepMatch[3] ?? ''}`.trim();
      if (base && prep) {
        name = base;
        notes = prep;
      }
    }
  }

  const sizeMatch = name.match(
    /^(extra large|x-large|small|medium|large)\s+(.+)$/i
  );
  if (sizeMatch) {
    const sizeLabel = sizeMatch[1].trim().toLowerCase();
    const rest = sizeMatch[2].trim();
    if (rest) {
      name = rest;
      notes = notes ? `${sizeLabel}; ${notes}` : sizeLabel;
    }
  }

  if (!name) {
    if (UNIT_ALIASES[maybeUnit]) {
      // "4 whole" / "1 item" with no ingredient name is not useful.
      return null;
    }
    name = rest.trim();
  }
  return {
    quantity: quantity ?? 1,
    unit,
    name,
    notes,
  };
}

function resolveCanonicalIngredient(
  rawName: string,
  allowUnknown: boolean
): { name: string | null; matchedByContains: boolean } {
  const key = normalizeIngredientKey(rawName);
  if (!key) return { name: null, matchedByContains: false };

  const aliasResolved = INGREDIENT_ALIASES[key] ?? rawName;
  const aliasKey = normalizeIngredientKey(aliasResolved);

  const exact = INGREDIENT_CATALOG.find(
    (ingredient) => normalizeIngredientKey(ingredient) === aliasKey
  );
  if (exact) return { name: exact, matchedByContains: false };

  const contained = INGREDIENT_CATALOG.find((ingredient) => {
    const canonical = normalizeIngredientKey(ingredient);
    return aliasKey.includes(canonical) || canonical.includes(aliasKey);
  });
  if (contained) return { name: contained, matchedByContains: true };

  return { name: allowUnknown ? rawName : null, matchedByContains: false };
}

function isIgnorableIngredientLabel(rawName: string): boolean {
  const key = normalizeIngredientKey(rawName);
  if (!key) return true;
  if (
    key === 'filling' ||
    key === 'topping' ||
    key === 'toppings' ||
    key === 'icing' ||
    key === 'crust' ||
    key === 'cake' ||
    key === 'dressing' ||
    key === 'salsa'
  ) {
    return true;
  }
  if (
    key === 'for the filling' ||
    key === 'for the topping' ||
    key === 'for the toppings' ||
    key === 'for the icing' ||
    key === 'for the crust' ||
    key === 'for the cake' ||
    key === 'for the dressing'
  ) {
    return true;
  }
  return false;
}

function parseIngredientsText(
  value: string | undefined,
  allowUnknown: boolean
): {
  ingredients: Array<{
    id: string;
    name: string;
    quantity: number;
    unit: string;
    notes: string | null;
    group: null;
  }>;
  unmatchedCount: number;
  unmatchedNames: string[];
} {
  if (!value) return { ingredients: [], unmatchedCount: 0, unmatchedNames: [] };
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const out = [];
  let unmatchedCount = 0;
  const unmatchedNames: string[] = [];
  let index = 1;
  for (const line of lines) {
    const parsed = parseIngredientLine(line);
    if (!parsed) continue;
    if (isIgnorableIngredientLabel(parsed.name)) continue;
    const canonical = resolveCanonicalIngredient(parsed.name, allowUnknown);
    if (!canonical.name) {
      unmatchedCount++;
      unmatchedNames.push(parsed.name);
      continue;
    }
    const notes =
      parsed.notes ||
      (canonical.matchedByContains &&
      normalizeIngredientKey(parsed.name) !== normalizeIngredientKey(canonical.name)
        ? parsed.name
        : null);
    out.push({
      id: `ing-${index++}`,
      name: canonical.name,
      quantity: parsed.quantity,
      unit: parsed.unit,
      notes,
      group: null,
    });
  }
  return { ingredients: out, unmatchedCount, unmatchedNames };
}

function placeholderInstructions() {
  return {
    detailed: [
      {
        step: 1,
        text: 'Follow the original recipe instructions from the source URL.',
        ingredients: [],
        duration: null,
      },
    ],
    shortened: [
      {
        step: 1,
        text: 'Follow source URL instructions.',
        ingredients: [],
      },
    ],
  };
}

async function importLine(
  row: RecipeItemRow,
  options: Pick<ImportOptions, 'allowUnknownIngredients'>
): Promise<{
  status: 'inserted' | 'updated' | 'skipped';
  unmatchedIngredients: number;
  unmatchedNames: string[];
}> {
  const title = row.name?.trim();
  if (!title) return { status: 'skipped', unmatchedIngredients: 0, unmatchedNames: [] };

  const sourceProvider = RECIPEITEMS_CORPUS_SOURCE_PROVIDER;
  const sourceId =
    row._id?.$oid?.trim() ||
    hashText(`${sourceProvider}|${row.url || ''}|${title}`);
  const blogSource = row.source?.trim() || null;

  const { ingredients, unmatchedCount, unmatchedNames } = parseIngredientsText(
    row.ingredients,
    options.allowUnknownIngredients
  );
  if (ingredients.length === 0) {
    return { status: 'skipped', unmatchedIngredients: unmatchedCount, unmatchedNames };
  }
  const recipeData = JSON.stringify({
    ingredients,
    instructions: placeholderInstructions(),
    nutrition: { perServing: { calories: 0, protein: 0, carbs: 0, fat: 0 } },
    _wftCorpus: RECIPEITEMS_CORPUS_DATA_TAG,
    _wftOriginalBlogSource: blogSource,
  });

  const upserted = await sql`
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
      ${title},
      ${row.description?.trim() || null},
      ${row.image?.trim() || null},
      ${row.url?.trim() || null},
      ${parseYieldToServings(row.recipeYield)},
      ${parseIsoDurationMinutes(row.prepTime)},
      ${parseIsoDurationMinutes(row.cookTime)},
      NULL,
      NULL,
      NULL,
      ${recipeData}::jsonb,
      ${sourceProvider},
      ${sourceId}
    )
    ON CONFLICT (source_provider, source_id) WHERE source_id IS NOT NULL DO UPDATE
    SET
      title = EXCLUDED.title,
      description = COALESCE(public.recipes.description, EXCLUDED.description),
      image_url = COALESCE(public.recipes.image_url, EXCLUDED.image_url),
      source_url = COALESCE(public.recipes.source_url, EXCLUDED.source_url),
      base_servings = COALESCE(public.recipes.base_servings, EXCLUDED.base_servings),
      prep_time = COALESCE(public.recipes.prep_time, EXCLUDED.prep_time),
      cook_time = COALESCE(public.recipes.cook_time, EXCLUDED.cook_time),
      recipe_data = jsonb_set(
        COALESCE(public.recipes.recipe_data, '{}'::jsonb),
        '{ingredients}',
        COALESCE(EXCLUDED.recipe_data->'ingredients', '[]'::jsonb),
        true
      )
    WHERE
      public.recipes.title IS DISTINCT FROM EXCLUDED.title
      OR public.recipes.description IS DISTINCT FROM COALESCE(public.recipes.description, EXCLUDED.description)
      OR public.recipes.image_url IS DISTINCT FROM COALESCE(public.recipes.image_url, EXCLUDED.image_url)
      OR public.recipes.source_url IS DISTINCT FROM COALESCE(public.recipes.source_url, EXCLUDED.source_url)
      OR public.recipes.base_servings IS DISTINCT FROM COALESCE(public.recipes.base_servings, EXCLUDED.base_servings)
      OR public.recipes.prep_time IS DISTINCT FROM COALESCE(public.recipes.prep_time, EXCLUDED.prep_time)
      OR public.recipes.cook_time IS DISTINCT FROM COALESCE(public.recipes.cook_time, EXCLUDED.cook_time)
      OR COALESCE(public.recipes.recipe_data->'ingredients', '[]'::jsonb)
         IS DISTINCT FROM COALESCE(EXCLUDED.recipe_data->'ingredients', '[]'::jsonb)
    RETURNING id, (xmax = 0) AS was_inserted
  `;

  const rowOut = upserted[0] as { was_inserted?: boolean } | undefined;
  return {
    status: !rowOut
      ? 'skipped'
      : rowOut.was_inserted
        ? 'inserted'
        : 'updated',
    unmatchedIngredients: unmatchedCount,
    unmatchedNames,
  };
}

function normalizeUnmatchedName(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/[.,;:()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildUnmatchedPayload(
  options: Pick<ImportOptions, 'filePath' | 'printUnmatchedTop'>,
  processed: number,
  unmatchedIngredients: number,
  unmatchedCounts: Map<string, number>
): {
  generatedAt: string;
  filePath: string;
  processed: number;
  unmatchedTotal: number;
  uniqueUnmatched: number;
  unmatchedTop: Array<{ name: string; count: number }>;
  unmatchedAll: Array<{ name: string; count: number }>;
} {
  const unmatchedAll = Array.from(unmatchedCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));
  return {
    generatedAt: new Date().toISOString(),
    filePath: options.filePath,
    processed,
    unmatchedTotal: unmatchedIngredients,
    uniqueUnmatched: unmatchedCounts.size,
    unmatchedTop: unmatchedAll.slice(0, options.printUnmatchedTop),
    unmatchedAll,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const stream = createReadStream(options.filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  let processed = 0;
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let unmatchedIngredients = 0;
  const unmatchedCounts = new Map<string, number>();
  let lastCheckpointProcessed = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;
    if (options.limit && processed >= options.limit) break;
    processed++;

    let parsed: RecipeItemRow;
    try {
      parsed = JSON.parse(line) as RecipeItemRow;
    } catch {
      skipped++;
      console.warn(`Skipping line ${processed}: invalid JSON`);
      continue;
    }

    const result = await importLine(parsed, options);
    unmatchedIngredients += result.unmatchedIngredients;
    for (const unmatched of result.unmatchedNames) {
      const key = normalizeUnmatchedName(unmatched);
      if (!key) continue;
      unmatchedCounts.set(key, (unmatchedCounts.get(key) ?? 0) + 1);
    }
    if (result.status === 'inserted') inserted++;
    else if (result.status === 'updated') updated++;
    else skipped++;

    if (processed % 250 === 0) {
      console.log(
        JSON.stringify(
          {
            progress: true,
            processed,
            inserted,
            updated,
            skipped,
            unmatchedIngredients,
          },
          null,
          2
        )
      );
    }

    if (
      options.reportUnmatchedPath &&
      options.reportUnmatchedEvery &&
      processed - lastCheckpointProcessed >= options.reportUnmatchedEvery
    ) {
      const payload = buildUnmatchedPayload(
        options,
        processed,
        unmatchedIngredients,
        unmatchedCounts
      );
      const reportPath = options.reportUnmatchedPath.replace(
        /\.json$/i,
        `.p${processed}.json`
      );
      mkdirSync(path.dirname(reportPath), { recursive: true });
      writeFileSync(reportPath, JSON.stringify(payload, null, 2), 'utf8');
      const frequent = payload.unmatchedAll
        .filter((entry) => entry.count >= options.checkpointMinCount)
        .slice(0, 100);
      console.log(
        JSON.stringify(
          {
            checkpoint: true,
            processed,
            unmatchedTotal: unmatchedIngredients,
            uniqueUnmatched: unmatchedCounts.size,
            reportPath,
            minCount: options.checkpointMinCount,
            frequent,
          },
          null,
          2
        )
      );
      lastCheckpointProcessed = processed;
    }
  }

  const finalPayload = buildUnmatchedPayload(
    options,
    processed,
    unmatchedIngredients,
    unmatchedCounts
  );
  const unmatchedTop = finalPayload.unmatchedTop;

  if (options.reportUnmatchedPath) {
    mkdirSync(path.dirname(options.reportUnmatchedPath), { recursive: true });
    writeFileSync(
      options.reportUnmatchedPath,
      JSON.stringify(finalPayload, null, 2),
      'utf8'
    );
  }

  console.log(
    JSON.stringify(
      {
        finished: true,
        filePath: options.filePath,
        processed,
        inserted,
        updated,
        skipped,
        unmatchedIngredients,
        uniqueUnmatchedIngredients: unmatchedCounts.size,
        unmatchedTop,
        unmatchedReportPath: options.reportUnmatchedPath || null,
        catalogSize: INGREDIENT_CATALOG.length,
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

