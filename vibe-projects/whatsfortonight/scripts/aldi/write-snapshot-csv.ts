/**
 * Write output/aldi_products_snapshot.csv from current DB state.
 */

import '../load-env';
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import { createNeonSql } from '../../lib/db/neon';
import { SOURCE_STORE_CHAIN } from './constants';

function csvEscape(s: string): string {
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function writeAldiSnapshotCsv(): Promise<string> {
  const sql = createNeonSql();

  const rows = await sql`
    SELECT
      p.id,
      p.store_chain,
      p.region,
      p.name,
      p.brand,
      p.category,
      p.breadcrumbs_json::text AS breadcrumbs_json,
      p.pack_size,
      p.unit,
      p.image_url,
      p.source_url,
      p.seo_category_slug,
      p.seo_product_slug,
      p.last_seen_at,
      p.barcode_hint,
      p.ingredients_text,
      p.allergen_text,
      pr.price,
      pr.currency,
      pr.promo_price,
      pr.scraped_at AS price_scraped_at,
      n.energy_kj,
      n.energy_kcal,
      n.fat,
      n.salt,
      m.open_food_facts_barcode,
      m.match_confidence,
      m.match_method,
      im.ingredient_id,
      im.mapping_type::text AS ingredient_mapping_type,
      im.confidence AS ingredient_confidence
    FROM public.retailer_catalog_products p
    LEFT JOIN LATERAL (
      SELECT price, currency, promo_price, scraped_at
      FROM public.retailer_catalog_prices
      WHERE retailer_catalog_product_id = p.id
      ORDER BY scraped_at DESC
      LIMIT 1
    ) pr ON true
    LEFT JOIN public.retailer_catalog_nutrition n
      ON n.retailer_catalog_product_id = p.id
    LEFT JOIN public.retailer_catalog_off_matching m
      ON m.retailer_catalog_product_id = p.id
    LEFT JOIN LATERAL (
      SELECT ingredient_id, mapping_type, confidence
      FROM public.retailer_catalog_ingredient_map
      WHERE retailer_catalog_product_id = p.id
      ORDER BY confidence DESC NULLS LAST
      LIMIT 1
    ) im ON true
    WHERE p.store_chain = ${SOURCE_STORE_CHAIN}
    ORDER BY p.name
  `;

  const list = rows as Record<string, unknown>[];
  const cols = Object.keys(list[0] ?? {});
  if (cols.length === 0) {
    const outDir = resolve(process.cwd(), 'output');
    try {
      mkdirSync(outDir, { recursive: true });
    } catch {
      /* exists */
    }
    const emptyPath = resolve(outDir, 'aldi_products_snapshot.csv');
    writeFileSync(emptyPath, 'name,source_url\n', 'utf8');
    return emptyPath;
  }

  const header = cols.join(',');
  const lines = [
    header,
    ...list.map((r) =>
      cols
        .map((c) => {
          const v = r[c];
          if (v === null || v === undefined) return '';
          if (typeof v === 'object') return csvEscape(JSON.stringify(v));
          return csvEscape(String(v));
        })
        .join(',')
    ),
  ];

  const outDir = resolve(process.cwd(), 'output');
  try {
    mkdirSync(outDir, { recursive: true });
  } catch {
    /* exists */
  }
  const outPath = resolve(outDir, 'aldi_products_snapshot.csv');
  writeFileSync(outPath, lines.join('\n'), 'utf8');
  return outPath;
}

async function main(): Promise<void> {
  const path = await writeAldiSnapshotCsv();
  console.log(`Wrote ${path}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
