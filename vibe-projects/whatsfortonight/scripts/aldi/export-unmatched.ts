/**
 * Export retailer rows that need manual OFF / ingredient review.
 */

import '../load-env';
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { createNeonSql } from '../../lib/db/neon';
import { parseAldiCli, aldiCliHelp } from './cli';
import { SOURCE_STORE_CHAIN } from './constants';

function csvEscape(s: string): string {
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function main(): Promise<void> {
  const flags = parseAldiCli(process.argv.slice(2));
  if (flags.help) {
    console.log(aldiCliHelp());
    return;
  }

  const sql = createNeonSql();
  const rows = await sql`
    SELECT
      p.id AS retailer_catalog_product_id,
      p.name,
      p.brand,
      p.category,
      p.source_url,
      p.seo_category_slug,
      p.seo_product_slug,
      p.barcode_hint,
      m.open_food_facts_barcode,
      m.match_confidence,
      m.match_method,
      im.ingredient_id,
      im.mapping_type::text AS mapping_type,
      im.confidence AS ingredient_confidence
    FROM public.retailer_catalog_products p
    LEFT JOIN public.retailer_catalog_off_matching m
      ON m.retailer_catalog_product_id = p.id
    LEFT JOIN LATERAL (
      SELECT id, ingredient_id, mapping_type, confidence
      FROM public.retailer_catalog_ingredient_map
      WHERE retailer_catalog_product_id = p.id
      ORDER BY confidence DESC NULLS LAST
      LIMIT 1
    ) im ON true
    WHERE p.store_chain = ${SOURCE_STORE_CHAIN}
      AND (
        m.id IS NULL
        OR m.open_food_facts_barcode IS NULL
        OR m.match_confidence < 0.75
        OR im.id IS NULL
        OR im.confidence < 0.5
      )
    ORDER BY p.name
  `;

  const list = rows as Record<string, string | null>[];
  const cols = [
    'retailer_catalog_product_id',
    'name',
    'brand',
    'category',
    'source_url',
    'barcode_hint',
    'open_food_facts_barcode',
    'match_confidence',
    'match_method',
    'ingredient_id',
    'mapping_type',
    'ingredient_confidence',
    'review_off_barcode',
    'review_ingredient_id',
    'notes',
  ];

  const lines: string[] = [cols.join(',')];
  for (const r of list) {
    const base = cols.slice(0, 11).map((c) => csvEscape(r[c] ?? ''));
    lines.push([...base, '', '', ''].join(','));
  }

  const outDir = resolve(process.cwd(), 'output');
  try {
    mkdirSync(outDir, { recursive: true });
  } catch {
    /* exists */
  }
  const outPath = resolve(outDir, 'aldi_unmatched_review.csv');
  if (flags.dryRun) {
    console.log(`[dry-run] Would write ${list.length} rows to ${outPath}`);
    return;
  }
  writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log(`Wrote ${list.length} rows → ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
