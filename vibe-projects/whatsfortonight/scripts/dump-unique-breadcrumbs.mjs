/**
 * Print all distinct strings that appear inside retailer_catalog_products.breadcrumbs_json arrays.
 * Usage: from repo root, DATABASE_URL in .env.local (or env).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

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
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl: url.includes('sslmode=require') || url.includes('neon.tech') ? { rejectUnauthorized: true } : undefined,
});

const sql = `
SELECT DISTINCT trim(x.crumb) AS crumb
FROM public.retailer_catalog_products p,
LATERAL (
  SELECT jsonb_array_elements_text(
    COALESCE(p.breadcrumbs_json::jsonb, '[]'::jsonb)
  ) AS crumb
) x
WHERE trim(x.crumb) <> ''
ORDER BY 1;
`;

async function main() {
  await client.connect();
  const { rows } = await client.query(sql);
  const lines = rows.map((r) => r.crumb);
  const outPath = join(root, 'output', 'unique-breadcrumbs.txt');
  try {
    mkdirSync(join(root, 'output'), { recursive: true });
    writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
  } catch {
    /* stdout only */
  }
  for (const line of lines) {
    process.stdout.write(`${line}\n`);
  }
  process.stderr.write(`\nWrote ${lines.length} unique breadcrumb labels to output/unique-breadcrumbs.txt\n`);
  process.stderr.write(
    'Add English lines for any NEW labels in data/retailer-breadcrumb-en.tsv (embedding layer). Check: node scripts/verify-breadcrumb-tsv-sync.mjs\n'
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
