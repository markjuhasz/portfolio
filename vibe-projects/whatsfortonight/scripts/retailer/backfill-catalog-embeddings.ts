/**
 * WHA-8: Fill retailer_catalog_products.search_embedding for semantic catalog search.
 * Uses same multilingual text as ingredient mapping (matchTextForRetailerIngredientMapping).
 *
 * Requires: migration 026, CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN, DATABASE_URL.
 *
 * Usage:
 *   npx tsx scripts/retailer/backfill-catalog-embeddings.ts
 *   npx tsx scripts/retailer/backfill-catalog-embeddings.ts --chain aldi --batch 80 --limit 500
 *   npx tsx scripts/retailer/backfill-catalog-embeddings.ts --chain aldi --refresh
 *   npx tsx scripts/retailer/backfill-catalog-embeddings.ts --chain aldi --refresh --dry-run
 */
import '../load-env';
import { pathToFileURL } from 'url';
import { createNeonSql } from '../../lib/db/neon';
import {
  CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION,
  DEFAULT_CLOUDFLARE_EMBEDDING_MODEL,
  embedTextsCloudflare,
  isCloudflareEmbeddingsConfigured,
} from '../../lib/ingestion/cloudflare-embeddings';
import { matchTextForRetailerIngredientMapping } from '../../lib/ingestion/retailer-product-match-text';

type Row = {
  id: string;
  name: string;
  breadcrumbs_json: unknown;
  en_name: string | null;
};

type BackfillCatalogEmbeddingsOptions = {
  chain?: string;
  batch?: number;
  limit?: number | null;
  refresh?: boolean;
  dryRun?: boolean;
};

function parseArgs(): Required<BackfillCatalogEmbeddingsOptions> {
  const argv = process.argv.slice(2);
  let chain = 'aldi';
  let batch = 64;
  let limit: number | null = null;
  let refresh = false;
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--chain' && argv[i + 1]) {
      chain = argv[++i].trim().toLowerCase();
    } else if (a === '--batch' && argv[i + 1]) {
      batch = Math.min(100, Math.max(1, parseInt(argv[++i], 10) || 64));
    } else if (a === '--limit' && argv[i + 1]) {
      const n = parseInt(argv[++i], 10);
      limit = Number.isFinite(n) && n > 0 ? n : null;
    } else if (a === '--refresh') {
      refresh = true;
    } else if (a === '--dry-run') {
      dryRun = true;
    }
  }
  return { chain, batch, limit, refresh, dryRun };
}

function vectorLiteral(v: number[]): string {
  if (v.length !== CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION) {
    throw new Error(
      `Embedding length ${v.length} (expected ${CLOUDFLARE_EMBEDDING_VECTOR_DIMENSION})`
    );
  }
  return `[${v.map((x) => (Number.isFinite(x) ? x : 0)).join(',')}]`;
}

export async function backfillCatalogEmbeddings(
  opts: BackfillCatalogEmbeddingsOptions = {}
): Promise<{ updated: number }> {
  if (!isCloudflareEmbeddingsConfigured()) {
    throw new Error(
      'CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (or CLOUDFLARE_AUTH_TOKEN) are required.'
    );
  }

  const chain = opts.chain?.trim().toLowerCase() || 'aldi';
  const batch = Math.min(100, Math.max(1, opts.batch ?? 64));
  const limit = opts.limit ?? null;
  const refresh = opts.refresh === true;
  const dryRun = opts.dryRun === true;
  const sql = createNeonSql();
  const model =
    process.env.CLOUDFLARE_EMBEDDING_MODEL?.trim() ||
    DEFAULT_CLOUDFLARE_EMBEDDING_MODEL;

  let rows = (await sql`
    SELECT id, name, breadcrumbs_json, en_name
    FROM public.retailer_catalog_products
    WHERE store_chain = ${chain}
      AND (${refresh} OR search_embedding IS NULL)
      AND COALESCE(grocery_kind, 'unknown') <> 'non_food'
    ORDER BY last_seen_at DESC NULLS LAST
  `) as Row[];

  if (limit != null) rows = rows.slice(0, limit);

  if (!rows.length) {
    console.log(refresh ? 'No rows to refresh.' : 'No rows to embed.');
    return { updated: 0 };
  }

  console.log(
    `Catalog embeddings: ${rows.length} row(s) · chain=${chain} · batch=${batch} · refresh=${refresh} · dryRun=${dryRun}`
  );

  let processed = 0;
  for (let offset = 0; offset < rows.length; offset += batch) {
    const chunk = rows.slice(offset, offset + batch);

    const texts = chunk.map((r) =>
      matchTextForRetailerIngredientMapping(
        r.name,
        r.breadcrumbs_json,
        r.en_name
      )
    );
    const vectors = await embedTextsCloudflare(texts, {
      model,
      maxBatch: batch,
      gapMs: 150,
      onProgress: (done, total) => {
        process.stdout.write(`\rEmbed ${done}/${total}…`);
      },
    });
    console.log('');

    for (let i = 0; i < chunk.length; i++) {
      const r = chunk[i];
      const vec = vectors[i];
      const lit = vectorLiteral(vec);
      if (dryRun) continue;
      await sql`
        UPDATE public.retailer_catalog_products
        SET
          search_embedding = CAST(${lit} AS vector),
          embedding_model = ${model},
          embedded_at = NOW()
        WHERE id = ${r.id}::uuid
      `;
    }

    processed += chunk.length;
    console.log(
      dryRun
        ? `[dry-run] Would update ${processed} products (chain=${chain})…`
        : `Updated ${processed} products (chain=${chain})…`
    );
  }

  return { updated: processed };
}

async function main(): Promise<void> {
  const opts = parseArgs();
  await backfillCatalogEmbeddings(opts);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
