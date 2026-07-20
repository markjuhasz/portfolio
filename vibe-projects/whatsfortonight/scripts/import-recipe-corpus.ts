import './load-env';

import type { RecipeProvider } from '../lib/types/external-recipe';
import {
  DEFAULT_CORPUS_QUERY_SEEDS,
  DEFAULT_CORPUS_PROVIDER_ORDER,
  runRecipeCorpusIngestion,
  type CorpusIngestionOptions,
} from '../lib/recipes/corpus-ingestion';

function parseProvider(value: string | undefined): RecipeProvider | undefined {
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

function parseArgs(argv: string[]): CorpusIngestionOptions {
  const options: CorpusIngestionOptions = {
    limit: 2000,
    pageSize: 25,
    concurrency: 3,
    maxPagesPerQuery: 20,
    dryRun: false,
    resume: false,
    enrichNutrition: false,
  };

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    const next = argv[index + 1];
    switch (arg) {
      case '--limit':
        options.limit = Math.max(1, Number(next));
        index++;
        break;
      case '--provider':
        options.provider = parseProvider(next);
        index++;
        break;
      case '--providers':
        options.providers = (next ?? '')
          .split(',')
          .map((value) => parseProvider(value))
          .filter((value): value is RecipeProvider => Boolean(value));
        index++;
        break;
      case '--query':
        options.query = next?.trim() || undefined;
        index++;
        break;
      case '--queries':
        options.queries = (next ?? '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
        index++;
        break;
      case '--page-size':
        options.pageSize = Math.max(1, Math.min(100, Number(next)));
        index++;
        break;
      case '--concurrency':
        options.concurrency = Math.max(1, Number(next));
        index++;
        break;
      case '--max-pages-per-query':
        options.maxPagesPerQuery = Math.max(1, Number(next));
        index++;
        break;
      case '--run-id':
        options.runId = next;
        index++;
        break;
      case '--resume':
        options.resume = true;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--enrich-nutrition':
        options.enrichNutrition = true;
        break;
      case '--help':
        printHelp();
        process.exit(0);
      default:
        break;
    }
  }

  if (!Number.isFinite(options.limit) || options.limit <= 0) {
    throw new Error('--limit must be a positive number');
  }
  if (!Number.isFinite(options.pageSize) || options.pageSize <= 0) {
    throw new Error('--page-size must be a positive number');
  }
  if (!Number.isFinite(options.concurrency) || options.concurrency <= 0) {
    throw new Error('--concurrency must be a positive number');
  }
  if (options.query && options.queries?.length) {
    throw new Error('Use either --query or --queries, not both');
  }
  if (options.provider && options.providers?.length) {
    throw new Error('Use either --provider or --providers, not both');
  }
  if (options.resume && !options.runId) {
    throw new Error('--resume requires --run-id');
  }

  return options;
}

function printHelp(): void {
  console.log(`Usage: npm run recipes:import-corpus -- [options]

Imports full global recipes into public.recipes and keeps external_recipe_facets in sync.

Options:
  --limit <n>             Number of inserted recipes to target (default 2000)
  --provider <name>       spoonacular | edamam | themealdb | recipepuppy | dummyjson | apininjas
  --providers <a,b,c>     Comma-separated provider order (default: keyed providers first)
  --query <text>          Single search query
  --queries <a,b,c>       Comma-separated search queries
  --page-size <n>         Search page size per request, max 100 (default 25)
  --concurrency <n>       Candidate processing concurrency (default 3)
  --max-pages-per-query <n>
                          Max pages to request for each provider/query pair (default 20)
  --run-id <uuid>         Reuse a known ingestion run id
  --resume                Resume the current query/offset for --run-id
  --dry-run               Discover, dedupe, transform, and validate without inserting recipes
  --enrich-nutrition      Use API Ninjas nutrition enrichment when API access is configured
  --help                  Show this message

Default queries:
  ${DEFAULT_CORPUS_QUERY_SEEDS.join(', ')}

Default providers:
  ${DEFAULT_CORPUS_PROVIDER_ORDER.join(', ')}`);
}

function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Unknown error';
  if (
    message.includes('recipe_ingestion_runs') ||
    message.includes('recipe_ingestion_items')
  ) {
    return `${message}. Apply the recipe ingestion migration first: npm run db:apply-032`;
  }
  return message;
}

function remainingToTarget(
  options: CorpusIngestionOptions,
  summary: { inserted: number; dryRun: number }
): number {
  const completed = options.dryRun ? summary.dryRun : summary.inserted;
  return Math.max(0, options.limit - completed);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  console.log(
    JSON.stringify(
      {
        started: true,
        options: {
          ...options,
          queries: options.queries ?? (options.query ? [options.query] : undefined),
        },
      },
      null,
      2
    )
  );

  const result = await runRecipeCorpusIngestion(options, (event) => {
    console.log(
      JSON.stringify(
        {
          progress: true,
          ...event,
          remainingToTarget: remainingToTarget(options, event.summary),
        },
        null,
        2
      )
    );
  });

  console.log(
    JSON.stringify(
      {
        finished: true,
        runId: result.runId,
        summary: result.summary,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        finished: false,
        error: formatError(error),
      },
      null,
      2
    )
  );
  process.exit(1);
});

