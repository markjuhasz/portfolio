import './load-env';

import pLimit from 'p-limit';
import { sql } from '../lib/db';
import {
  enrichRecipeWithApiNinjasNutrition,
  shouldEstimateNutrition,
} from '../lib/nutrition/recipe-enrichment';
import type { ProcessedRecipeInput, RecipeData } from '../lib/types/recipe';

type Options = {
  limit: number;
  offset: number;
  concurrency: number;
  dryRun: boolean;
};

type RecipeRow = {
  id: string;
  title: string;
  description: string | null;
  base_servings: number | null;
  prep_time: number | null;
  cook_time: number | null;
  difficulty: string | null;
  cuisine: string | null;
  category: string | null;
  recipe_data: RecipeData | null;
};

function parseArgs(argv: string[]): Options {
  const options: Options = {
    limit: 200,
    offset: 0,
    concurrency: 3,
    dryRun: false,
  };

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    const next = argv[index + 1];
    switch (arg) {
      case '--limit':
        options.limit = Math.max(1, Number(next));
        index++;
        break;
      case '--offset':
        options.offset = Math.max(0, Number(next));
        index++;
        break;
      case '--concurrency':
        options.concurrency = Math.max(1, Number(next));
        index++;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--help':
        console.log(`Usage: npm run recipes:backfill-nutrition -- [options]

Options:
  --limit <n>         Max recipes to process (default 200)
  --offset <n>        SQL offset into recipes missing kcal (default 0)
  --concurrency <n>   Concurrent enrichments (default 3)
  --dry-run           Compute estimates without writing updates
  --help              Show this message`);
        process.exit(0);
      default:
        break;
    }
  }

  return options;
}

function mapRowToInput(row: RecipeRow): ProcessedRecipeInput | null {
  const data = row.recipe_data;
  if (!data || !Array.isArray(data.ingredients) || data.ingredients.length === 0) return null;
  if (!data.instructions?.detailed || !data.instructions?.shortened) return null;
  return {
    title: row.title,
    description: row.description ?? '',
    baseServings: Math.max(1, row.base_servings ?? 1),
    prepTime: Math.max(1, row.prep_time ?? 1),
    cookTime: Math.max(1, row.cook_time ?? 1),
    difficulty:
      row.difficulty === 'easy' || row.difficulty === 'medium' || row.difficulty === 'hard'
        ? row.difficulty
        : 'medium',
    cuisine: row.cuisine ?? '',
    category: row.category ?? '',
    ingredients: data.ingredients,
    instructions: data.instructions,
    nutrition: data.nutrition ?? {
      perServing: { calories: 0, protein: 0, carbs: 0, fat: 0 },
    },
  };
}

async function fetchRows(options: Options): Promise<RecipeRow[]> {
  return (await sql`
    SELECT
      id,
      title,
      description,
      base_servings,
      prep_time,
      cook_time,
      difficulty,
      cuisine,
      category,
      recipe_data
    FROM public.recipes
    WHERE COALESCE((recipe_data->'nutrition'->'perServing'->>'calories')::numeric, 0) <= 0
    ORDER BY updated_at DESC
    OFFSET ${options.offset}
    LIMIT ${options.limit}
  `) as RecipeRow[];
}

async function processOne(row: RecipeRow, options: Options): Promise<'updated' | 'skipped' | 'failed'> {
  try {
    const input = mapRowToInput(row);
    if (!input) return 'skipped';
    if (!shouldEstimateNutrition(input)) return 'skipped';

    const enriched = await enrichRecipeWithApiNinjasNutrition(input, {
      persistIngredientProfiles: true,
    });
    if (!enriched.nutrition?.meta?.isEstimated) return 'skipped';

    if (options.dryRun) return 'updated';

    const nextRecipeData = {
      ...row.recipe_data,
      nutrition: enriched.nutrition,
    };
    await sql`
      UPDATE public.recipes
      SET recipe_data = ${JSON.stringify(nextRecipeData)}::jsonb,
          updated_at = NOW()
      WHERE id = ${row.id}::uuid
    `;
    return 'updated';
  } catch (error) {
    console.warn(`Nutrition backfill failed for recipe ${row.id}:`, error);
    return 'failed';
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const rows = await fetchRows(options);
  const summary = {
    candidates: rows.length,
    updated: 0,
    skipped: 0,
    failed: 0,
  };

  const limit = pLimit(options.concurrency);
  const results = await Promise.all(rows.map((row) => limit(() => processOne(row, options))));
  for (const result of results) {
    summary[result] += 1;
  }
  console.log(JSON.stringify({ ...summary, dryRun: options.dryRun }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
