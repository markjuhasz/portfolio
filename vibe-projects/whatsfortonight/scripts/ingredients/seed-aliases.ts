/**
 * Seed public.ingredient_aliases from data/ingredient-aliases-en-hu.tsv.
 *
 * Usage (repo root):
 *   npm run ingredients:seed-aliases
 *   npx tsx scripts/ingredients/seed-aliases.ts --dry-run
 *
 * Matches each row's ingredient name against public.ingredients.name case-insensitively
 * (taxonomy from migrations 009, 020, 023, 033 — see data/ingredient-aliases-en-hu.tsv header).
 * Rows whose ingredient cannot be resolved are logged and skipped.
 */

import '../load-env';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createNeonSql } from '../../lib/db/neon';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const TSV_PATH = join(repoRoot, 'data', 'ingredient-aliases-en-hu.tsv');
const SOURCE_TAG = 'seed:en-hu-v1';

type Row = { ingredient: string; alias: string; locale: string };

function parseTsv(text: string): Row[] {
  const rows: Row[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = raw.split('\t');
    if (parts.length < 3) continue;
    const ingredient = parts[0].trim();
    const alias = parts[1].trim();
    const locale = parts[2].trim().toLowerCase();
    if (!ingredient || !alias || !locale) continue;
    rows.push({ ingredient, alias, locale });
  }
  return rows;
}

export async function seedIngredientAliases(opts: { dryRun?: boolean } = {}): Promise<{
  loaded: number;
  upserted: number;
  skippedMissing: number;
  missing: string[];
}> {
  const dryRun = opts.dryRun === true;
  const sql = createNeonSql();
  const text = readFileSync(TSV_PATH, 'utf8');
  const rows = parseTsv(text);
  console.log(`Loaded ${rows.length} alias rows from ${TSV_PATH}`);

  const names = Array.from(new Set(rows.map((r) => r.ingredient.toLowerCase())));
  const lookup = (await sql`
    SELECT id, name FROM public.ingredients
    WHERE lower(name) = ANY(${names}::text[])
  `) as Array<{ id: string; name: string }>;
  const byLower = new Map<string, string>();
  for (const r of lookup) byLower.set(r.name.toLowerCase(), r.id);

  let inserted = 0;
  let skippedMissing = 0;
  const missing = new Set<string>();

  for (const r of rows) {
    const id = byLower.get(r.ingredient.toLowerCase());
    if (!id) {
      skippedMissing++;
      missing.add(r.ingredient);
      continue;
    }
    if (dryRun) {
      inserted++;
      continue;
    }
    await sql`
      INSERT INTO public.ingredient_aliases (ingredient_id, alias, locale, source)
      VALUES (${id}, ${r.alias}, ${r.locale}, ${SOURCE_TAG})
      ON CONFLICT (ingredient_id, lower(alias), locale) DO NOTHING
    `;
    inserted++;
  }

  console.log(
    `${dryRun ? '[dry-run] Would upsert' : 'Upserted'} ${inserted} aliases; skipped ${skippedMissing} with no matching ingredient.`
  );
  if (missing.size) {
    console.log('Ingredient names with no match in public.ingredients:');
    for (const name of Array.from(missing).sort()) console.log(`  - ${name}`);
  }
  return {
    loaded: rows.length,
    upserted: inserted,
    skippedMissing,
    missing: Array.from(missing).sort(),
  };
}

async function main(): Promise<void> {
  await seedIngredientAliases({ dryRun: process.argv.includes('--dry-run') });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
