/**
 * Apply 028_shopping_list_product_refs.sql — matched SKU + price snapshot on shopping_list.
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

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl:
    url.includes('sslmode=require') || url.includes('neon.tech')
      ? { rejectUnauthorized: true }
      : undefined,
});

const name = '028_shopping_list_product_refs.sql';
const path = join(root, 'supabase', 'migrations', name);

async function main() {
  const sql = readFileSync(path, 'utf8');
  await client.connect();
  process.stdout.write(`Applying ${name}... `);
  await client.query(sql);
  console.log('ok');
}

main()
  .catch((e) => {
    console.error('FAILED');
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
