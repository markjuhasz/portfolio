import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const root = dirname(fileURLToPath(import.meta.url)) + '/..';
try {
  const raw = readFileSync(join(root, '.env.local'), 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^DATABASE_URL=(.+)$/);
    if (m) {
      process.env.DATABASE_URL = m[1].trim();
      break;
    }
  }
} catch {
  /* ignore */
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL not set');
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl: url.includes('sslmode=require') || url.includes('neon.tech') ? { rejectUnauthorized: true } : undefined,
});

const sql = `
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'retailer_catalog_products'
  AND column_name LIKE 'grocery%'
ORDER BY column_name;
`;

async function main() {
  await client.connect();
  const { rows } = await client.query(sql);
  if (rows.length === 0) {
    console.log(
      'No grocery_* columns on public.retailer_catalog_products — migration 021 likely not applied.'
    );
    console.log('Run: npm run db:apply-021');
  } else {
    console.log('Found:');
    for (const r of rows) console.log(' ', r.column_name, r.data_type, r.is_nullable);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
