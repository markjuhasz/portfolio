/**
 * Match retailer catalog rows to Open Food Facts (barcode + fuzzy search).
 */

import '../load-env';
import { pathToFileURL } from 'url';
import type { NormalizedProduct } from '../../lib/schemas/product.schema';
import { parseAldiCli, aldiCliHelp } from './cli';
import { SOURCE_STORE_CHAIN } from './constants';
import { aldiOpenFoodFactsDelayMs } from './ingest-tuning';
const FUZZY_AUTO_THRESHOLD = 0.88;
const BRIDGE_THRESHOLD = 0.92;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function tokenize(s: string): Set<string> {
  const n = s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim();
  return new Set(n.split(/\s+/).filter((t) => t.length > 1));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) {
    if (b.has(x)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function scoreCandidate(
  row: { name: string; brand: string | null; category: string | null },
  off: NormalizedProduct
): number {
  const a = tokenize(`${row.brand ?? ''} ${row.name}`);
  const b = tokenize(off.name ?? '');
  const base = jaccard(a, b);
  const brandBoost =
    row.brand && off.name?.toLowerCase().includes(row.brand.toLowerCase()) ? 0.07 : 0;
  return Math.min(1, base + brandBoost);
}

export async function matchOpenFoodFacts(flags: ReturnType<typeof parseAldiCli>): Promise<{
  matched: number;
  skipped: number;
  bridged: number;
}> {
  const { createNeonSql } = await import('../../lib/db/neon');
  const { getProductByBarcode, searchProducts } = await import('../../lib/api/openfoodfacts');
  const { upsertStoreOfferFromOff, fetchOpenFoodFactsProduct } = await import(
    '../../lib/open-food-facts'
  );
  const sql = createNeonSql();
  const storeRows = await sql`
    SELECT id FROM public.stores WHERE slug = 'aldi-budapest' LIMIT 1
  `;
  const storeId = (storeRows[0] as { id: string } | undefined)?.id ?? null;
  const bridge =
    process.env.ALDI_OFF_BRIDGE_TO_STORE_PRODUCTS?.trim().toLowerCase() === 'true' ||
    process.env.ALDI_OFF_BRIDGE_TO_STORE_PRODUCTS === '1';

  const products = await sql`
    SELECT id, name, brand, category, pack_size, barcode_hint
    FROM public.retailer_catalog_products
    WHERE store_chain = ${SOURCE_STORE_CHAIN}
  `;
  const productRows = products as {
    id: string;
    name: string;
    brand: string | null;
    category: string | null;
    pack_size: string | null;
    barcode_hint: string | null;
  }[];

  console.log(
    `OFF match: checking ${productRows.length} Aldi catalog row(s) with ${aldiOpenFoodFactsDelayMs()}ms API delay`
  );

  let matched = 0;
  let skipped = 0;
  let bridged = 0;
  let checked = 0;

  for (const p of productRows) {
    checked += 1;
    if (checked === 1 || checked % 100 === 0 || checked === productRows.length) {
      console.log(
        `OFF match progress: ${checked}/${productRows.length} checked, ${matched} matched, ${skipped} skipped`
      );
    }

    let barcode: string | null = p.barcode_hint?.replace(/\D/g, '') ?? null;
    let confidence = 0;
    let method = 'none';
    let matchedProduct: NormalizedProduct | null = null;

    if (barcode && barcode.length >= 8) {
      const off = await getProductByBarcode(barcode);
      await sleep(aldiOpenFoodFactsDelayMs());
      if (off.ok) {
        matchedProduct = off.product;
        barcode = off.product.ean.replace(/\D/g, '');
        confidence = 0.99;
        method = 'barcode';
      }
    }

    if (!matchedProduct) {
      const q = [p.brand, p.name].filter(Boolean).join(' ').slice(0, 120);
      const hits = await searchProducts(q);
      await sleep(aldiOpenFoodFactsDelayMs());
      let best: { off: NormalizedProduct; score: number } | null = null;
      for (const h of hits) {
        const sc = scoreCandidate(p, h);
        if (!best || sc > best.score) best = { off: h, score: sc };
      }
      if (best && best.score >= FUZZY_AUTO_THRESHOLD) {
        matchedProduct = best.off;
        barcode = best.off.ean.replace(/\D/g, '');
        confidence = best.score;
        method = 'fuzzy_search';
      }
    }

    if (!matchedProduct || !barcode) {
      skipped += 1;
      continue;
    }

    if (flags.dryRun) {
      matched += 1;
      continue;
    }

    await sql`
      INSERT INTO public.retailer_catalog_off_matching (
        retailer_catalog_product_id,
        open_food_facts_barcode,
        match_confidence,
        match_method,
        updated_at
      )
      VALUES (
        ${p.id}::uuid,
        ${barcode},
        ${confidence},
        ${method},
        NOW()
      )
      ON CONFLICT (retailer_catalog_product_id) DO UPDATE SET
        open_food_facts_barcode = EXCLUDED.open_food_facts_barcode,
        match_confidence = EXCLUDED.match_confidence,
        match_method = EXCLUDED.match_method,
        updated_at = NOW()
    `;

    matched += 1;

    if (bridge && storeId && confidence >= BRIDGE_THRESHOLD) {
      const off = await fetchOpenFoodFactsProduct(barcode);
      await sleep(aldiOpenFoodFactsDelayMs());
      if (off.ok) {
        await upsertStoreOfferFromOff(storeId, off.product, {
          price_huf: null,
          availability_confidence: null,
          aisle_category: p.category,
          seasonal_score: null,
        });
        bridged += 1;
      }
    }
  }

  return { matched, skipped, bridged };
}

async function main(): Promise<void> {
  const flags = parseAldiCli(process.argv.slice(2));
  if (flags.help) {
    console.log(aldiCliHelp());
    return;
  }
  const r = await matchOpenFoodFacts(flags);
  console.log(`OFF match: ${r.matched} matched, ${r.skipped} skipped, ${r.bridged} bridged to store_products`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
