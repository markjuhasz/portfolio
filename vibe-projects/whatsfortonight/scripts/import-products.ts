/**
 * Curated Budapest chain catalog → Neon store_products + Open Food Facts enrichment.
 * Usage: npm run import-products  (reads `.env.local` / `.env` before DB modules load)
 * Or: DATABASE_URL=... npx tsx scripts/import-products.ts
 *
 * `lib/db/neon` calls `getDatabaseUrl()` at import time, so we dynamic-import env + DB
 * after `load-env` runs (static sibling imports are not ordered reliably).
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, join } from 'path';

type CatalogueRow = {
  ean: string;
  price_huf?: number | null;
  availability_confidence?: number | null;
  aisle_category?: string | null;
  seasonal_score?: number | null;
};

const CHAIN_FILES: { file: string; storeSlug: string }[] = [
  { file: 'tesco.json', storeSlug: 'tesco-budapest' },
  { file: 'spar.json', storeSlug: 'spar-corvin' },
  { file: 'lidl.json', storeSlug: 'lidl-blaha' },
  { file: 'aldi.json', storeSlug: 'aldi-budapest' },
];

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function main(): Promise<void> {
  await import('./load-env');
  const { createNeonSql } = await import('../lib/db/neon');
  const { fetchOpenFoodFactsProduct, upsertStoreOfferFromOff } = await import(
    '../lib/open-food-facts'
  );

  const sql = createNeonSql();
  const dataDir = resolve(process.cwd(), 'data/budapest-chains');

  for (const { file, storeSlug } of CHAIN_FILES) {
    const path = join(dataDir, file);
    if (!existsSync(path)) {
      console.warn(`Skip missing file: ${path}`);
      continue;
    }

    const storeRows = await sql`
      SELECT id FROM public.stores WHERE slug = ${storeSlug} LIMIT 1
    `;
    const storeId = (storeRows[0] as { id: string } | undefined)?.id;
    if (!storeId) {
      console.error(`Store not found for slug ${storeSlug} — run migration 012.`);
      process.exit(1);
    }

    const raw = JSON.parse(readFileSync(path, 'utf8')) as CatalogueRow[];
    if (!Array.isArray(raw)) {
      console.error(`Invalid JSON array: ${path}`);
      process.exit(1);
    }

    console.log(`Importing ${raw.length} SKUs → ${storeSlug} (${storeId})`);

    let ok = 0;
    let fail = 0;
    for (const row of raw) {
      const ean = String(row.ean).replace(/\D/g, '');
      if (ean.length < 8) {
        fail += 1;
        continue;
      }
      const off = await fetchOpenFoodFactsProduct(ean);
      if (!off.ok) {
        console.warn(`  OFF miss ${ean}: ${off.error}`);
        fail += 1;
        await sleep(200);
        continue;
      }
      await upsertStoreOfferFromOff(String(storeId), off.product, {
        price_huf: row.price_huf ?? null,
        availability_confidence: row.availability_confidence ?? null,
        aisle_category: row.aisle_category ?? null,
        seasonal_score: row.seasonal_score ?? null,
      });
      ok += 1;
      await sleep(350);
    }

    console.log(`  Done: ${ok} ok, ${fail} skipped/errors`);
  }

  console.log('Import finished.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
