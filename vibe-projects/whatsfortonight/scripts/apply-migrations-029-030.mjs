/**
 * Apply 029 + 030 SQL migrations to DATABASE_URL from .env.local.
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

const MIGRATIONS = [
  '029_ingredient_product_pick_events.sql',
  '030_storage_match_rejections.sql',
];

async function main() {
  await client.connect();
  for (const name of MIGRATIONS) {
    const filePath = join(root, 'supabase', 'migrations', name);
    const sql = readFileSync(filePath, 'utf8');
    process.stdout.write(`Applying ${name}... `);
    await client.query(sql);
    console.log('ok');
  }

  const verify = await client.query(`
    SELECT
      to_regclass('public.ingredient_product_pick_events') AS pick_events,
      to_regclass('public.storage_match_rejections') AS rejections
  `);
  console.log('Verification:', verify.rows[0]);
}

main()
  .catch((e) => {
    console.error('FAILED');
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
