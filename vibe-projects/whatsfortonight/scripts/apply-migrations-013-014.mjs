/**
 * Applies only 013 + 014 (safe when 009–012 were applied earlier by hand or differ).
 * Loads DATABASE_URL from .env.local like apply-pantry-related-migrations.mjs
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

const MIGRATIONS = ['013_shopping_list_groups.sql', '014_external_recipe_facets.sql'];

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
