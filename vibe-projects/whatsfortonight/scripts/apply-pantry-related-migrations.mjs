/**
 * Applies SQL migrations in order (009–016) using node-postgres.
 * Usage: from repo root, DATABASE_URL must be set (e.g. load .env.local in shell).
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

function loadDatabaseUrlFromEnvLocal() {
  try {
    const raw = readFileSync(join(root, '.env.local'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^DATABASE_URL=(.+)$/);
      if (m) {
        process.env.DATABASE_URL = m[1].trim();
        return;
      }
    }
  } catch {
    /* ignore */
  }
}
loadDatabaseUrlFromEnvLocal();

const MIGRATIONS = [
  '009_pantry_module.sql',
  '010_migrate_shelf_to_pantry.sql',
  '011_external_api_cache.sql',
  '012_budapest_stores_composite_store_products.sql',
  '013_shopping_list_groups.sql',
  '014_external_recipe_facets.sql',
  '015_retailer_catalog_aldi.sql',
  '016_pantry_location_herbs_spices.sql',
  '017_retailer_catalog_seo_slugs.sql',
  '018_pantry_retailer_catalog.sql',
  '019_retailer_catalog_nutriscore.sql',
  '020_cooking_ingredients_catalog.sql',
  '021_retailer_grocery_kind.sql',
  '022_retailer_catalog_non_food_breadcrumbs.sql',
  '023_widen_ingredients_tofu_lettuce.sql',
  '024_retailer_catalog_en_name.sql',
];

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl: url.includes('sslmode=require') || url.includes('neon.tech') ? { rejectUnauthorized: true } : undefined,
});

async function main() {
  await client.connect();
  for (const name of MIGRATIONS) {
    const path = join(root, 'supabase', 'migrations', name);
    const sql = readFileSync(path, 'utf8');
    process.stdout.write(`Applying ${name}... `);
    try {
      await client.query(sql);
      console.log('ok');
    } catch (e) {
      console.error('FAILED');
      console.error(e);
      process.exitCode = 1;
      break;
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
