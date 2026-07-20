/**
 * Fetch product detail pages, parse, normalize, save to Neon.
 */

import '../load-env';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';

const ROKSH_MARKER = '.roksh_catalog_ingested';
import { createRetailHttpClient } from '../../lib/ingestion/http-client';
import {
  assertScrapeAllowed,
  getRetailScrapeProvider,
  isRetailScrapeEnabled,
} from '../../lib/ingestion/env';
import { parseProductHtml } from './parse-product';
import { normalizeParsedProduct } from './normalize-products';
import { saveParsedProductPipeline } from './save-products';
import { aldiCliHelp, parseAldiCli, type AldiCliFlags } from './cli';
import { SOURCE_STORE_CHAIN } from './constants';
import { aldiHtmlFetchConcurrency, aldiHtmlFetchGapMs } from './ingest-tuning';

function readUrlList(): string[] {
  const path = resolve(process.cwd(), 'output/aldi_product_urls.json');
  if (!existsSync(path)) {
    throw new Error(`Missing ${path}. Run fetch-category-pages.ts first or pass --products-only.`);
  }
  const raw = JSON.parse(readFileSync(path, 'utf8')) as unknown;
  if (!Array.isArray(raw)) throw new Error('aldi_product_urls.json must be a JSON array of URLs');
  return raw.map(String);
}

async function loadUrlsFromDb(limit: number | undefined): Promise<string[]> {
  const { createNeonSql } = await import('../../lib/db/neon');
  const sql = createNeonSql();
  const rows = limit
    ? await sql`
        SELECT source_url FROM public.retailer_catalog_products
        WHERE store_chain = ${SOURCE_STORE_CHAIN}
        ORDER BY last_seen_at DESC
        LIMIT ${limit}
      `
    : await sql`
        SELECT source_url FROM public.retailer_catalog_products
        WHERE store_chain = ${SOURCE_STORE_CHAIN}
        ORDER BY last_seen_at DESC
      `;
  return (rows as { source_url: string }[]).map((r) => r.source_url);
}

export async function fetchProductPages(flags: AldiCliFlags): Promise<void> {
  if (!isRetailScrapeEnabled()) {
    if (process.env.ALDI_RUN_ORCHESTRATOR) {
      console.warn('RETAIL_SCRAPE_ENABLED=false — skipping product fetch (orchestrator).');
      return;
    }
    assertScrapeAllowed();
  }

  if (getRetailScrapeProvider() === 'csv') {
    if (!process.env.ALDI_RUN_ORCHESTRATOR) {
      console.error('RETAIL_SCRAPE_PROVIDER=csv — skipping product page fetch.');
      process.exit(0);
    }
    console.warn('RETAIL_SCRAPE_PROVIDER=csv — skipping product page fetch (orchestrator).');
    return;
  }

  const markerPath = resolve(process.cwd(), 'output', ROKSH_MARKER);
  if (!flags.productsOnly && existsSync(markerPath)) {
    console.warn(
      'Catalog was ingested via ROKSH API (output/.roksh_catalog_ingested). Skipping HTML product fetch. Delete that file to force storefront HTML parsing.'
    );
    return;
  }

  let urls: string[] = [];
  if (flags.productsOnly) {
    urls = await loadUrlsFromDb(flags.limit);
    if (urls.length === 0) {
      throw new Error('No products in DB for --products-only.');
    }
  } else {
    urls = readUrlList();
  }

  if (flags.limit != null && !flags.productsOnly) {
    urls = urls.slice(0, flags.limit);
  }

  const { min: htmlGapMin, max: htmlGapMax } = aldiHtmlFetchGapMs();
  const http = createRetailHttpClient({
    concurrency: aldiHtmlFetchConcurrency(),
    minGapMs: htmlGapMin,
    maxGapMs: htmlGapMax,
  });
  let ok = 0;
  let fail = 0;

  for (const url of urls) {
    const res = await http.fetchText(url);
    if (!res.ok) {
      console.warn(`FAIL ${url} → ${res.error}`);
      fail += 1;
      continue;
    }
    try {
      const parsed = parseProductHtml(res.url, res.body);
      const normalized = normalizeParsedProduct(parsed);
      await saveParsedProductPipeline(normalized, res.body, null, {
        dryRun: flags.dryRun,
      });
      ok += 1;
    } catch (e) {
      console.warn(`Parse/save error ${url}`, e);
      fail += 1;
    }
  }

  console.log(`Product pages: ${ok} ok, ${fail} failed`);
}

async function main(): Promise<void> {
  const flags = parseAldiCli(process.argv.slice(2));
  if (flags.help) {
    console.log(aldiCliHelp());
    return;
  }

  try {
    await fetchProductPages(flags);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
