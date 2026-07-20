import './load-env';

import { sql } from '../lib/db';

const BBC_SOURCE_TAG = 'bbc-goodfood';

function parseArgs(argv: string[]) {
  return {
    dryRun: argv.includes('--dry-run'),
    help: argv.includes('--help'),
  };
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

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(`Usage: npm run recipes:purge-bbc -- [--dry-run]

Deletes rows tagged with recipe_data._wftCorpusSource='bbc-goodfood'.`);
    return;
  }

  const purgedCount = await purgeBbcRecipes(options.dryRun);
  console.log(
    JSON.stringify(
      {
        finished: true,
        dryRun: options.dryRun,
        sourceTag: BBC_SOURCE_TAG,
        purgedCount,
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

