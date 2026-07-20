/**
 * Search Open Food Facts (search.pl) and print JSON rows for
 * `data/budapest-chains/<chain>.json` (add price_huf, aisle_category, etc.).
 *
 *   npx tsx scripts/off-search-eans.ts "tej" 25
 */

const q = process.argv[2] ?? 'milk';
const limit = Math.min(50, Math.max(1, parseInt(process.argv[3] || '20', 10) || 20));

async function main() {
  const params = new URLSearchParams({
    action: 'process',
    json: '1',
    search_terms: q,
    page_size: String(limit),
  });
  const url = `https://world.openfoodfacts.org/cgi/search.pl?${params}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    console.error('HTTP', res.status);
    process.exit(1);
  }
  const data = (await res.json()) as { products?: Record<string, unknown>[] };
  const products = data.products ?? [];
  const rows = products
    .map((p) => String(p.code ?? '').replace(/\D/g, ''))
    .filter((c) => c.length >= 8);

  const catalogue = rows.map((ean) => ({
    ean,
    price_huf: null as number | null,
    availability_confidence: 0.85,
    aisle_category: null as string | null,
    seasonal_score: null as number | null,
  }));

  console.log(JSON.stringify(catalogue, null, 2));
  console.error(`\n# ${rows.length} barcodes for query "${q}" — merge into aldi.json etc., set prices, then npm run import-products`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
