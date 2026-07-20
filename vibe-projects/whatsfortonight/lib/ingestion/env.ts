/**
 * Feature flags for retailer ingestion scripts (server-side / CLI only).
 */

/** When false, crawl scripts must not perform HTTP (use DB snapshots or CSV). */
export function isRetailScrapeEnabled(): boolean {
  const v = process.env.RETAIL_SCRAPE_ENABLED?.trim().toLowerCase();
  if (v === '0' || v === 'false' || v === 'no' || v === 'off') return false;
  return true;
}

/** `aldi` | `csv` — csv skips live storefront fetch; use normalized rows from disk/DB only. */
export function getRetailScrapeProvider(): 'aldi' | 'csv' {
  const v = process.env.RETAIL_SCRAPE_PROVIDER?.trim().toLowerCase();
  return v === 'csv' ? 'csv' : 'aldi';
}

export function assertScrapeAllowed(): void {
  if (!isRetailScrapeEnabled()) {
    throw new Error(
      'Live scraping is disabled (RETAIL_SCRAPE_ENABLED=false). Use CSV import or enable scraping in .env.'
    );
  }
  if (getRetailScrapeProvider() === 'csv') {
    throw new Error(
      'RETAIL_SCRAPE_PROVIDER=csv — live storefront fetch is disabled. Import CSV or set provider to aldi.'
    );
  }
}
