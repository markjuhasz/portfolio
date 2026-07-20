/**
 * Summarize output/retailer_catalog_products_export.json (from Neon / pg export).
 * Optional: filter product names by regex and write a small JSON slice for review.
 *
 * Usage:
 *   node scripts/catalog-export-stats.mjs
 *   node scripts/catalog-export-stats.mjs --match "tejföl|joghurt" --limit 50
 */
import { readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = dirname(fileURLToPath(import.meta.url)) + '/..';

const args = process.argv.slice(2);
let matchRe = null;
let limit = 40;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--match' && args[i + 1]) {
    matchRe = new RegExp(args[i + 1], 'iu');
    i += 1;
  }
  if (args[i] === '--limit' && args[i + 1]) {
    limit = Math.max(1, parseInt(args[i + 1], 10) || 40);
    i += 1;
  }
}

const path = join(root, 'output', 'retailer_catalog_products_export.json');
const data = JSON.parse(readFileSync(path, 'utf8'));
const { rows } = data;

const nf = rows.filter((r) => r.grocery_kind === 'non_food').length;
const fd = rows.filter((r) => r.grocery_kind === 'food_drink').length;
const un = rows.filter((r) => r.grocery_kind === 'unknown').length;

const summary = {
  source: path,
  total: rows.length,
  grocery_kind: { non_food: nf, food_drink: fd, unknown: un },
};

console.log(JSON.stringify(summary, null, 2));

if (matchRe) {
  const slice = rows.filter((r) => matchRe.test(r.name)).slice(0, limit);
  const out = join(root, 'output', 'catalog-export-filtered-slice.json');
  writeFileSync(out, JSON.stringify({ match: String(matchRe), count: slice.length, rows: slice }, null, 2), 'utf8');
  console.log(`wrote ${out} (${slice.length} rows, limit ${limit})`);
}
