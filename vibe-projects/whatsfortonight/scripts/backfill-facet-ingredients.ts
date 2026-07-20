import './load-env';

import pLimit from 'p-limit';
import { sql } from '../lib/db';
import {
  DISCOVERY_MIN_INGREDIENTS,
  processedRecipeMeetsDiscoveryQuality,
} from '../lib/discover/quality';
import { transformExternalRecipes } from '../lib/recipes/api-transformers';
import { getExternalRecipeById } from '../lib/recipes/external-apis';
import { upsertExternalRecipeFacet } from '../lib/recipes/external-facets';
import type { ExternalRecipe } from '../lib/types/external-recipe';

type Provider = ExternalRecipe['provider'];

type BackfillOptions = {
  limit: number;
  provider?: Provider;
  dryRun: boolean;
  concurrency: number;
  offset: number;
};

type FacetRefRow = {
  source: Provider;
  source_id: string;
};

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

function parseArgs(argv: string[]): BackfillOptions {
  const options: BackfillOptions = {
    limit: 100,
    dryRun: false,
    concurrency: 4,
    offset: 0,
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
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--concurrency':
        options.concurrency = Math.max(1, Number(next));
        index++;
        break;
      case '--offset':
        options.offset = Math.max(0, Number(next));
        index++;
        break;
      case '--help':
        console.log(`Usage: npm run recipes:backfill-facets -- [options]

Options:
  --limit <n>         Max facet rows to backfill (default 100)
  --provider <name>   spoonacular | edamam | themealdb | recipepuppy | dummyjson | apininjas
  --offset <n>        SQL offset into low-quality facet rows (default 0)
  --concurrency <n>   Detail/upsert concurrency (default 4)
  --dry-run           Fetch + transform without writing facets
  --help              Show this message`);
        process.exit(0);
      default:
        break;
    }
  }

  return options;
}

async function fetchFacetRefs(options: BackfillOptions): Promise<FacetRefRow[]> {
  if (options.provider) {
    return (await sql`
      SELECT source, source_id
      FROM public.external_recipe_facets
      WHERE source = ${options.provider}
        AND jsonb_array_length(ingredients_json) < ${DISCOVERY_MIN_INGREDIENTS}
      ORDER BY updated_at DESC
      OFFSET ${options.offset}
      LIMIT ${options.limit}
    `) as FacetRefRow[];
  }

  return (await sql`
    SELECT source, source_id
    FROM public.external_recipe_facets
    WHERE jsonb_array_length(ingredients_json) < ${DISCOVERY_MIN_INGREDIENTS}
    ORDER BY updated_at DESC
    OFFSET ${options.offset}
    LIMIT ${options.limit}
  `) as FacetRefRow[];
}

async function backfillOneExternal(
  external: ExternalRecipe,
  dryRun: boolean
): Promise<
  'inserted' | 'updated' | 'dry_run' | 'skipped_missing_detail' | 'skipped_low_quality'
> {
  const detailed = await getExternalRecipeById(external.provider, external.id);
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
  const refs = await fetchFacetRefs(options);
  const externals = refs.map((row) => ({
    provider: row.source,
    id: row.source_id,
    title: '',
  })) as ExternalRecipe[];

  const summary = {
    candidates: refs.length,
    inserted: 0,
    updated: 0,
    dry_run: 0,
    skipped_missing_detail: 0,
    skipped_low_quality: 0,
  };

  const limit = pLimit(options.concurrency);
  const results = await Promise.all(
    externals.map((external) => limit(() => backfillOneExternal(external, options.dryRun)))
  );

  for (const status of results) {
    if (status in summary) {
      summary[status as keyof typeof summary] += 1;
    }
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
