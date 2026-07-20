import '../load-env';
import { pathToFileURL } from 'node:url';
import { createNeonSql } from '../../lib/db/neon';
import { RECIPEITEMS_INGREDIENT_CATALOG } from '../../lib/ingredients/recipeitems-catalog';

type SeedOptions = {
  dryRun: boolean;
};

function parseArgs(argv: string[]): SeedOptions {
  return {
    dryRun: argv.includes('--dry-run'),
  };
}

export async function seedRecipeitemsIngredientCatalog(
  options: SeedOptions
): Promise<{ total: number; inserted: number; existing: number }> {
  const sql = createNeonSql();
  const names = Array.from(
    new Set(RECIPEITEMS_INGREDIENT_CATALOG.map((name) => name.trim()).filter(Boolean))
  );

  const existingRows = (await sql`
    SELECT name FROM public.ingredients
    WHERE lower(name) = ANY(${names.map((n) => n.toLowerCase())}::text[])
  `) as Array<{ name: string }>;

  const existing = new Set(existingRows.map((row) => row.name.trim().toLowerCase()));
  const missing = names.filter((name) => !existing.has(name.toLowerCase()));

  if (!options.dryRun) {
    for (const name of missing) {
      await sql`
        INSERT INTO public.ingredients (name, category, nutriscore_grade, additives_risk)
        VALUES (${name}, 'other', NULL, NULL)
      `;
    }
  }

  return {
    total: names.length,
    inserted: missing.length,
    existing: existing.size,
  };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const result = await seedRecipeitemsIngredientCatalog(options);
  console.log(
    JSON.stringify(
      {
        dryRun: options.dryRun,
        totalCatalog: result.total,
        wouldInsert: options.dryRun ? result.inserted : undefined,
        inserted: options.dryRun ? undefined : result.inserted,
        alreadyPresent: result.existing,
      },
      null,
      2
    )
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
