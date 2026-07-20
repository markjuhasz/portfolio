export type AldiCliFlags = {
  limit?: number;
  category?: string;
  productsOnly: boolean;
  refreshPrices: boolean;
  /** Re-upsert all products from ROKSH (e.g. backfill seo_* slugs), not only new IDs */
  refreshExisting: boolean;
  /** Cloudflare embeddinggemma + cosine map on product name (needs CLOUDFLARE_* env) */
  embeddings: boolean;
  dryRun: boolean;
  help: boolean;
};

export function parseAldiCli(argv: string[]): AldiCliFlags {
  const flags: AldiCliFlags = {
    productsOnly: false,
    refreshPrices: false,
    refreshExisting: false,
    embeddings: false,
    dryRun: false,
    help: false,
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      flags.help = true;
      continue;
    }
    if (arg === '--products-only') {
      flags.productsOnly = true;
      continue;
    }
    if (arg === '--refresh-prices') {
      flags.refreshPrices = true;
      continue;
    }
    if (arg === '--refresh') {
      flags.refreshExisting = true;
      continue;
    }
    if (arg === '--embeddings') {
      flags.embeddings = true;
      continue;
    }
    if (arg === '--dry-run') {
      flags.dryRun = true;
      continue;
    }
    const limitM = arg.match(/^--limit=(\d+)$/i);
    if (limitM) {
      flags.limit = Number(limitM[1]);
      continue;
    }
    const catM = arg.match(/^--category=(.+)$/i);
    if (catM) {
      flags.category = catM[1].trim();
      continue;
    }
  }

  return flags;
}

export function aldiCliHelp(): string {
  return `
Aldi HU ingestion flags:
  --limit=N           Max products or categories processed (optional)
  --category=SLUG     Filter category URL or slug substring
  --products-only     Skip category discovery/listing; use URLs from DB or stdin flow
  --refresh-prices    Prefer price refresh when re-fetching product pages
  --refresh           Re-upsert existing catalog rows (prices + SEO slugs for storefront URLs)
  --embeddings        Map ingredients and catalog search embeddings (Cloudflare; CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN)
  --dry-run           No database writes
  --help              Show this help

Throughput (optional env — see scripts/aldi/ingest-tuning.ts):
  ALDI_CATEGORY_DELAY_MS, ALDI_PRODUCT_CONCURRENCY, ALDI_HTML_CONCURRENCY,
  ALDI_HTML_MIN_GAP_MS, ALDI_HTML_MAX_GAP_MS, ALDI_OFF_DELAY_MS, ALDI_DISCOVER_CONCURRENCY

Ingredient embeddings (--embeddings): CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN,
  optional CLOUDFLARE_EMBEDDING_MODEL, INGREDIENT_EMBED_TOP_K,
  INGREDIENT_EMBED_MIN_HYBRID, INGREDIENT_EMBED_MIN_HYBRID_UNKNOWN,
  INGREDIENT_HYBRID_WEIGHT_COS, INGREDIENT_EMBED_GAP_MS

The orchestrated aldi:run also seeds data/ingredient-aliases-en-hu.tsv before ingredient mapping.
`.trim();
}
