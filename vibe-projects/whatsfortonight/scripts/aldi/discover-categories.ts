/**
 * Discover category URLs from ROKSH shopservice (shop.aldi.hu backend) and persist to retailer_discovered_categories.
 */

import '../load-env';
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import {
  assertScrapeAllowed,
  getRetailScrapeProvider,
  isRetailScrapeEnabled,
} from '../../lib/ingestion/env';
import { createNeonSql } from '../../lib/db/neon';
import { ALDI_HU_ORIGIN } from './constants';
import { aldiCliHelp, parseAldiCli, type AldiCliFlags } from './cli';
import { aldiDiscoverConcurrency } from './ingest-tuning';
import { fetchFullCategoryList, type RokshCategoryNode } from './roksh-shopservice';

function categoryStorefrontUrl(progId: string): string {
  return `${ALDI_HU_ORIGIN}/kinalat/kategoria-blokk/${encodeURIComponent(progId)}`;
}

/**
 * Every category with a ProgID can be queried via CategoryProductList(progId).
 * (The API may mark nodes IsLeaf=false while still listing products at that level.)
 */
function flattenCategoriesWithProgId(
  nodes: RokshCategoryNode[],
  parentProgId: string | null
): { label: string; url: string; parent_url: string | null }[] {
  const out: { label: string; url: string; parent_url: string | null }[] = [];
  for (const n of nodes) {
    const pid = n.ProgID?.trim();
    if (!pid) continue;
    const parentUrl = parentProgId ? categoryStorefrontUrl(parentProgId) : ALDI_HU_ORIGIN;
    out.push({
      label: n.CategoryName,
      url: categoryStorefrontUrl(pid),
      parent_url: parentProgId ? parentUrl : ALDI_HU_ORIGIN,
    });
    if (n.ChildList?.length) {
      out.push(...flattenCategoriesWithProgId(n.ChildList, pid));
    }
  }
  return out;
}

export async function discoverCategories(flags: AldiCliFlags): Promise<number> {
  if (!isRetailScrapeEnabled()) {
    if (process.env.ALDI_RUN_ORCHESTRATOR) {
      console.warn('RETAIL_SCRAPE_ENABLED=false — skipping category discovery (orchestrator).');
      return 0;
    }
    assertScrapeAllowed();
  }

  if (getRetailScrapeProvider() === 'csv') {
    if (!process.env.ALDI_RUN_ORCHESTRATOR) {
      console.error('RETAIL_SCRAPE_PROVIDER=csv — skipping live category discovery.');
      process.exit(0);
    }
    console.warn('RETAIL_SCRAPE_PROVIDER=csv — skipping discover (orchestrator).');
    return 0;
  }

  const tree = await fetchFullCategoryList();
  const rows = flattenCategoriesWithProgId(tree, null);

  const outDir = resolve(process.cwd(), 'output');
  try {
    mkdirSync(outDir, { recursive: true });
  } catch {
    /* exists */
  }
  writeFileSync(resolve(outDir, 'aldi_categories.json'), JSON.stringify(rows, null, 2), 'utf8');

  if (flags.dryRun) {
    console.log(`[dry-run] Would upsert ${rows.length} categories. Wrote output/aldi_categories.json`);
    return rows.length;
  }

  const neonSql = createNeonSql();
  const discoverConc = aldiDiscoverConcurrency();
  let n = 0;
  for (let i = 0; i < rows.length; i += discoverConc) {
    const chunk = rows.slice(i, i + discoverConc);
    await Promise.all(
      chunk.map((r) =>
        neonSql`
      INSERT INTO public.retailer_discovered_categories (label, url, parent_url, discovered_at)
      VALUES (${r.label}, ${r.url}, ${r.parent_url}, NOW())
      ON CONFLICT (url) DO UPDATE SET
        label = EXCLUDED.label,
        parent_url = EXCLUDED.parent_url,
        discovered_at = EXCLUDED.discovered_at
    `
      )
    );
    n += chunk.length;
  }

  console.log(`Discovered ${n} category URLs via ROKSH API (output/aldi_categories.json).`);
  return n;
}

async function main(): Promise<void> {
  const flags = parseAldiCli(process.argv.slice(2));
  if (flags.help) {
    console.log(aldiCliHelp());
    return;
  }

  try {
    await discoverCategories(flags);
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
