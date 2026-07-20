import './load-env';

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pLimit from 'p-limit';
import { processedRecipeMeetsDiscoveryQuality } from '../lib/discover/quality';
import { transformExternalRecipes } from '../lib/recipes/api-transformers';
import type { ExternalRecipe, SearchOptions } from '../lib/types/external-recipe';
import {
  apiNinjasClient,
  dummyJsonClient,
  edamamClient,
  getExternalRecipeById,
  recipePuppyClient,
  searchExternalRecipes,
  spoonacularClient,
  themealdbClient,
} from '../lib/recipes/external-apis';
import { upsertExternalRecipeFacet } from '../lib/recipes/external-facets';
import { sql } from '../lib/db';

type Provider = ExternalRecipe['provider'];

type SeedOptions = {
  limit: number;
  query?: string;
  provider?: Provider;
  dryRun: boolean;
  concurrency: number;
  offsetFile?: string;
  pageSize: number;
};

type ResumeState = {
  queryIndex: number;
  offset: number;
};

const DEFAULT_QUERY_SEEDS = [
  'chicken dinner',
  'high protein dinner',
  'vegetarian dinner',
  'pasta',
  'soup',
  'salad',
  'rice bowl',
  'fish dinner',
  'mexican dinner',
  'italian dinner',
  'asian dinner',
  'budget dinner',
];

function parseProvider(value: string | undefined): Provider | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  switch (normalized) {
    case 'spoonacular':
    case 'edamam':
    case 'themealdb':
    case 'recipepuppy':
    case 'dummyjson':
    case 'apininjas':
      return normalized;
    default:
      throw new Error(`Unsupported provider: ${value}`);
  }
}

function parseArgs(argv: string[]): SeedOptions {
  const options: SeedOptions = {
    limit: 100,
    dryRun: false,
    concurrency: 4,
    pageSize: 12,
  };

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    const next = argv[index + 1];
    switch (arg) {
      case '--limit':
        options.limit = Math.max(1, Number(next));
        index++;
        break;
      case '--query':
        options.query = next?.trim() || undefined;
        index++;
        break;
      case '--provider':
        options.provider = parseProvider(next);
        index++;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--concurrency':
        options.concurrency = Math.max(1, Number(next));
        index++;
        break;
      case '--offset-file':
        options.offsetFile = next;
        index++;
        break;
      case '--page-size':
        options.pageSize = Math.max(1, Math.min(50, Number(next)));
        index++;
        break;
      case '--help':
        console.log(`Usage: npm run recipes:seed-facets -- [options]

Options:
  --limit <n>         Max candidate recipes to process (default 100)
  --query <text>      Single query instead of the built-in seed set
  --provider <name>   spoonacular | edamam | themealdb | recipepuppy | dummyjson | apininjas
  --page-size <n>     Search page size per request (default 12)
  --concurrency <n>   Detail/upsert concurrency (default 4)
  --offset-file <p>   JSON file for resumable queryIndex/offset state
  --dry-run           Fetch + transform without writing facets
  --help              Show this message`);
        process.exit(0);
      default:
        break;
    }
  }

  if (!Number.isFinite(options.limit) || options.limit <= 0) {
    throw new Error('--limit must be a positive number');
  }
  if (!Number.isFinite(options.concurrency) || options.concurrency <= 0) {
    throw new Error('--concurrency must be a positive number');
  }
  if (!Number.isFinite(options.pageSize) || options.pageSize <= 0) {
    throw new Error('--page-size must be a positive number');
  }
  return options;
}

async function loadResumeState(filePath: string | undefined): Promise<ResumeState> {
  if (!filePath) return { queryIndex: 0, offset: 0 };
  try {
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ResumeState>;
    return {
      queryIndex: Math.max(0, parsed.queryIndex ?? 0),
      offset: Math.max(0, parsed.offset ?? 0),
    };
  } catch {
    return { queryIndex: 0, offset: 0 };
  }
}

async function saveResumeState(
  filePath: string | undefined,
  state: ResumeState
): Promise<void> {
  if (!filePath) return;
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(state, null, 2));
}

function clientForProvider(provider: Provider) {
  switch (provider) {
    case 'spoonacular':
      return spoonacularClient;
    case 'edamam':
      return edamamClient;
    case 'themealdb':
      return themealdbClient;
    case 'recipepuppy':
      return recipePuppyClient;
    case 'dummyjson':
      return dummyJsonClient;
    case 'apininjas':
      return apiNinjasClient;
  }
}

async function searchSeedBatch(
  query: string,
  offset: number,
  options: SeedOptions
): Promise<ExternalRecipe[]> {
  const searchOptions: SearchOptions = {
    query,
    maxResults: options.pageSize,
    offset,
  };
  if (options.provider) {
    return clientForProvider(options.provider).searchRecipes(searchOptions);
  }
  return searchExternalRecipes(searchOptions);
}

async function ingestOneExternal(
  external: ExternalRecipe,
  dryRun: boolean
): Promise<
  'inserted' | 'updated' | 'dry_run' | 'skipped_missing_detail' | 'skipped_low_quality'
> {
  const detailed =
    external.ingredients && external.ingredients.length >= 3
      ? external
      : await getExternalRecipeById(external.provider, external.id);
  if (!detailed) return 'skipped_missing_detail';

  const processed = transformExternalRecipes([detailed])[0];
  if (!processed || !processedRecipeMeetsDiscoveryQuality(processed)) {
    return 'skipped_low_quality';
  }
  if (dryRun) return 'dry_run';

  const existing = await sql`
    SELECT 1
    FROM public.external_recipe_facets
    WHERE source = ${detailed.provider}
      AND source_id = ${String(detailed.id)}
    LIMIT 1
  `;
  await upsertExternalRecipeFacet({ external: detailed, processed });
  return existing.length > 0 ? 'updated' : 'inserted';
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const queries = options.query ? [options.query] : DEFAULT_QUERY_SEEDS;
  const seen = new Set<string>();
  const summary = {
    searched: 0,
    inserted: 0,
    updated: 0,
    dry_run: 0,
    skipped_missing_detail: 0,
    skipped_low_quality: 0,
    errors: 0,
  };

  let processed = 0;
  let resume = await loadResumeState(options.offsetFile);

  for (let queryIndex = resume.queryIndex; queryIndex < queries.length; queryIndex++) {
    const query = queries[queryIndex];
    let offset = queryIndex === resume.queryIndex ? resume.offset : 0;

    while (processed < options.limit) {
      const batch = await searchSeedBatch(query, offset, options);
      const fresh = batch.filter((recipe) => {
        const key = `${recipe.provider}:${recipe.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      if (fresh.length === 0) break;

      summary.searched += fresh.length;
      const limit = pLimit(options.concurrency);
      const results = await Promise.all(
        fresh.map((external) => limit(() => ingestOneExternal(external, options.dryRun)))
      );
      for (const status of results) {
        if (status in summary) {
          summary[status as keyof typeof summary] += 1;
        }
      }

      processed += fresh.length;
      offset += batch.length;
      resume = { queryIndex, offset };
      await saveResumeState(options.offsetFile, resume);

      console.log(
        JSON.stringify(
          {
            query,
            offset,
            processed,
            summary,
          },
          null,
          2
        )
      );

      if (batch.length < options.pageSize) break;
      if (processed >= options.limit) break;
    }
  }

  console.log(JSON.stringify({ finished: true, summary }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
