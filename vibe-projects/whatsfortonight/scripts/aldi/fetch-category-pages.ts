/**
 * Load products per discovered category via ROKSH shopservice (CategoryProductList) and upsert into Neon.
 * The storefront HTML shell does not expose listing links to Cheerio; the API is the supported path.
 */

import '../load-env';
import { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import {
  assertScrapeAllowed,
  getRetailScrapeProvider,
  isRetailScrapeEnabled,
} from '../../lib/ingestion/env';
import { createNeonSql } from '../../lib/db/neon';
import { fetchCategoryProductList } from './roksh-shopservice';
import { rokshCategoryProductToParsed, rokshProductSourceUrl } from './roksh-map-product';
import { normalizeParsedProduct } from './normalize-products';
import { saveParsedProductPipeline } from './save-products';
import { aldiCliHelp, parseAldiCli, type AldiCliFlags } from './cli';
import { SOURCE_STORE_CHAIN } from './constants';
import {
  aldiCategoryApiDelayMs,
  aldiRokshUpsertConcurrency,
} from './ingest-tuning';

const ROKSH_MARKER = '.roksh_catalog_ingested';

/** Parse ROKSH canonical source_url → product id (same format as rokshProductSourceUrl). */
function rokshProductIdFromSourceUrl(url: string): number | null {
  const m = url.match(/\/kinalat\/termek\/(\d+)(?:\/)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function progIdFromCategoryUrl(url: string): string | null {
  try {
    const m = url.match(/kategoria-blokk\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

export async function fetchCategoryPages(flags: AldiCliFlags): Promise<void> {
  if (!isRetailScrapeEnabled()) {
    if (process.env.ALDI_RUN_ORCHESTRATOR) {
      console.warn('RETAIL_SCRAPE_ENABLED=false — skipping ROKSH category ingest (orchestrator).');
      return;
    }
    assertScrapeAllowed();
  }

  if (getRetailScrapeProvider() === 'csv') {
    if (!process.env.ALDI_RUN_ORCHESTRATOR) {
      console.error('RETAIL_SCRAPE_PROVIDER=csv — skipping ROKSH category ingest.');
      process.exit(0);
    }
    console.warn('RETAIL_SCRAPE_PROVIDER=csv — skipping ROKSH category ingest (orchestrator).');
    return;
  }

  const sql = createNeonSql();
  const catRows = flags.category
    ? await sql`
        SELECT url, label FROM public.retailer_discovered_categories
        WHERE url ILIKE ${'%' + flags.category + '%'}
        ORDER BY discovered_at DESC
      `
    : await sql`
        SELECT url, label FROM public.retailer_discovered_categories
        ORDER BY discovered_at DESC
      `;

  const categories = catRows as { url: string; label: string }[];
  if (categories.length === 0) {
    throw new Error(
      'No categories in retailer_discovered_categories. Run discover-categories.ts first.'
    );
  }

  const outDir = resolve(process.cwd(), 'output');
  try {
    mkdirSync(outDir, { recursive: true });
  } catch {
    /* exists */
  }

  const urlsJsonPath = resolve(outDir, 'aldi_product_urls.json');
  let priorUrlList: string[] = [];
  if (existsSync(urlsJsonPath)) {
    try {
      const raw = JSON.parse(readFileSync(urlsJsonPath, 'utf8')) as unknown;
      if (Array.isArray(raw)) priorUrlList = raw.map(String);
    } catch {
      /* ignore */
    }
  }

  const markerPath = resolve(outDir, ROKSH_MARKER);
  if (existsSync(markerPath)) {
    try {
      unlinkSync(markerPath);
    } catch {
      /* ignore */
    }
  }

  const seenThisRun = new Set<number>();
  const dbProductIds = new Set<number>();
  const existingRows = await sql`
    SELECT source_url FROM public.retailer_catalog_products
    WHERE store_chain = ${SOURCE_STORE_CHAIN}
  `;
  let preloaded = 0;
  for (const row of existingRows as { source_url: string }[]) {
    const id = rokshProductIdFromSourceUrl(row.source_url);
    if (id != null) {
      dbProductIds.add(id);
      preloaded += 1;
    }
  }
  console.log(
    flags.refreshExisting
      ? `ROKSH ingest: --refresh will re-upsert all products (deduped within this run only). DB had ${preloaded} id(s).`
      : `ROKSH ingest: preloaded ${preloaded} existing product id(s) from DB (canonical /kinalat/termek/{id} URLs).`
  );

  const categoryDelayMs = aldiCategoryApiDelayMs();
  const upsertConcurrency = aldiRokshUpsertConcurrency();
  console.log(
    `[ROKSH] tuning: shopservice pause ${categoryDelayMs}ms · Neon upsert concurrency ${upsertConcurrency}`
  );

  const collectedUrls: string[] = [];
  let ok = 0;
  let skipped = 0;
  let fail = 0;

  const flushPartialUrlList = (): void => {
    try {
      const merged = [...new Set([...priorUrlList, ...collectedUrls])];
      writeFileSync(urlsJsonPath, JSON.stringify(merged, null, 2), 'utf8');
      console.warn(
        `\n[ROKSH] Partial URL list written (${merged.length} entr${merged.length === 1 ? 'y' : 'ies'}) → ${urlsJsonPath}`
      );
    } catch {
      /* ignore */
    }
  };
  const onInterrupt = (): void => {
    flushPartialUrlList();
    process.exitCode = 130;
    process.exit(130);
  };
  process.once('SIGINT', onInterrupt);
  process.once('SIGTERM', onInterrupt);

  /** Neon serverless = one HTTP round-trip per query; parallel upserts amortize latency. */
  const LOG_EVERY_N_UPSERTS = 75;

  try {
  outer: for (let ci = 0; ci < categories.length; ci++) {
    const c = categories[ci]!;
    const progId = progIdFromCategoryUrl(c.url);
    if (!progId) {
      console.warn(`Skip category (no progId in url): ${c.label} — ${c.url}`);
      continue;
    }

    let products: Record<string, unknown>[];
    try {
      products = await fetchCategoryProductList(progId);
    } catch (e) {
      console.warn(`ROKSH CategoryProductList failed ${c.label} (${progId}):`, e);
      fail += 1;
      continue;
    }

    console.log(
      `[ROKSH] [${ci + 1}/${categories.length}] ${c.label} (${progId}) — ${products.length} product row(s) from API`
    );

    if (categoryDelayMs > 0) {
      await sleep(categoryDelayMs);
    }

    const budgetRemaining =
      flags.limit != null
        ? Math.max(0, flags.limit - collectedUrls.length)
        : Number.POSITIVE_INFINITY;

    const work: Record<string, unknown>[] = [];
    for (const raw of products) {
      if (work.length >= budgetRemaining) break;
      const pid = Number(raw['productID']);
      if (!Number.isFinite(pid) || pid <= 0) continue;
      if (seenThisRun.has(pid)) {
        skipped += 1;
        continue;
      }
      if (!flags.refreshExisting && dbProductIds.has(pid)) {
        skipped += 1;
        continue;
      }
      seenThisRun.add(pid);
      work.push(raw);
    }

    let upsertsThisCategory = 0;
    for (let wi = 0; wi < work.length; wi += upsertConcurrency) {
      if (flags.limit != null && collectedUrls.length >= flags.limit) break outer;

      const chunk = work.slice(wi, wi + upsertConcurrency);
      const results = await Promise.allSettled(
        chunk.map(async (raw) => {
          const pid = Number(raw['productID']);
          const parsed = rokshCategoryProductToParsed(raw);
          const normalized = normalizeParsedProduct(parsed);
          const rawHtml = `<!-- roksh CategoryProductList -->\n`;
          await saveParsedProductPipeline(normalized, rawHtml, raw as Record<string, unknown>, {
            dryRun: flags.dryRun,
            skipRawSnapshot: true,
          });
          return { pid, sourceUrl: rokshProductSourceUrl(pid) };
        })
      );

      for (let ri = 0; ri < results.length; ri++) {
        const r = results[ri]!;
        if (r.status === 'fulfilled') {
          collectedUrls.push(r.value.sourceUrl);
          ok += 1;
          upsertsThisCategory += 1;
          if (ok % LOG_EVERY_N_UPSERTS === 0) {
            console.log(
              `[ROKSH] …${ok} product(s) upserted (concurrency ${upsertConcurrency}, category: ${c.label})`
            );
          }
        } else {
          const pid = Number(chunk[ri]?.['productID']);
          console.warn(`Save failed product ${pid}`, r.reason);
          fail += 1;
        }
      }

      if (flags.limit != null && collectedUrls.length >= flags.limit) break outer;
    }

    if (upsertsThisCategory > 0) {
      console.log(
        `[ROKSH]   → ${upsertsThisCategory} upsert(s) written for "${c.label}"${flags.refreshExisting ? ' [refresh]' : ''}`
      );
    }
  }
  } finally {
    process.removeListener('SIGINT', onInterrupt);
    process.removeListener('SIGTERM', onInterrupt);
  }

  const mergedUrls = [...new Set([...priorUrlList, ...collectedUrls])];
  writeFileSync(urlsJsonPath, JSON.stringify(mergedUrls, null, 2), 'utf8');

  if (!flags.dryRun) {
    writeFileSync(markerPath, `${new Date().toISOString()}\n`, 'utf8');
  }

  console.log(
    `ROKSH ingest: ${ok} new product(s) saved, ${skipped} skipped (already in DB or duplicate in run), ${fail} category/query failures, ${mergedUrls.length} total URLs in ${urlsJsonPath}` +
      (flags.dryRun ? ' [dry-run]' : '')
  );
}

async function main(): Promise<void> {
  const flags = parseAldiCli(process.argv.slice(2));
  if (flags.help) {
    console.log(aldiCliHelp());
    return;
  }

  try {
    await fetchCategoryPages(flags);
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
