/**
 * Orchestrate Aldi HU ingestion: discover → list → product fetch → OFF → ingredients → CSV + stats.
 */

import '../load-env';
import { parseAldiCli, aldiCliHelp } from './cli';
import { discoverCategories } from './discover-categories';
import { fetchCategoryPages } from './fetch-category-pages';
import { fetchProductPages } from './fetch-product-pages';
import { matchOpenFoodFacts } from './match-open-food-facts';
import { mapToIngredients } from './map-to-ingredients';
import { writeAldiSnapshotCsv } from './write-snapshot-csv';
import { getAldiPipelineStats, formatStats } from './stats';
import { seedIngredientAliases } from '../ingredients/seed-aliases';
import { backfillCatalogEmbeddings } from '../retailer/backfill-catalog-embeddings';

async function main(): Promise<void> {
  process.env.ALDI_RUN_ORCHESTRATOR = '1';
  const flags = parseAldiCli(process.argv.slice(2));
  if (flags.help) {
    console.log(aldiCliHelp());
    return;
  }

  const skipDiscover = flags.productsOnly;

  if (!skipDiscover) {
    console.log('--- discover categories ---');
    await discoverCategories(flags);
    console.log('--- fetch category listings ---');
    await fetchCategoryPages(flags);
  }

  console.log('--- fetch product pages ---');
  await fetchProductPages(flags);

  console.log('--- match Open Food Facts ---');
  await matchOpenFoodFacts(flags);

  console.log('--- seed ingredient aliases ---');
  await seedIngredientAliases({ dryRun: flags.dryRun });

  console.log('--- map ingredients ---');
  await mapToIngredients(flags);

  if (flags.embeddings) {
    console.log('--- catalog search embeddings ---');
    await backfillCatalogEmbeddings({
      chain: 'aldi',
      refresh: flags.refreshExisting,
      dryRun: flags.dryRun,
    });
  }

  if (!flags.dryRun) {
    console.log('--- snapshot CSV ---');
    const path = await writeAldiSnapshotCsv();
    console.log(`Wrote ${path}`);
  }

  console.log('--- summary ---');
  const stats = await getAldiPipelineStats();
  console.log(formatStats(stats));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
