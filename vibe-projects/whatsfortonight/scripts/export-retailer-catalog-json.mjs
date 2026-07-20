import { mkdirSync, readFileSync, writeFileSync } from 'fs';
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
  console.error('DATABASE_URL missing');
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl:
    url.includes('neon') || url.includes('sslmode=require')
      ? { rejectUnauthorized: true }
      : undefined,
});

const sql = `
SELECT id::text, name, en_name, en_name_at, category, grocery_kind,
  COALESCE(breadcrumbs_json::jsonb, '[]'::jsonb) AS breadcrumbs_json
FROM public.retailer_catalog_products
WHERE store_chain = 'aldi'
ORDER BY name
`;

async function main() {
  await client.connect();
  const { rows } = await client.query(sql);
  mkdirSync(join(root, 'output'), { recursive: true });
  const out = {
    exported_at: new Date().toISOString(),
    count: rows.length,
    store_chain: 'aldi',
    rows,
  };
  writeFileSync(
    join(root, 'output', 'retailer_catalog_products_export.json'),
    JSON.stringify(out),
    'utf8'
  );
  console.log('wrote output/retailer_catalog_products_export.json', rows.length, 'rows');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
