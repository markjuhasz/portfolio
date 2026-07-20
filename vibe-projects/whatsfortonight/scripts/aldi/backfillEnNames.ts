import '../load-env';
import pg from 'pg';
import { freeAiTranslate } from '../../lib/api/freeAiTranslate';
import { englishHintsFromBreadcrumbsJson } from './breadcrumbEnHints';
import { SOURCE_STORE_CHAIN } from './constants';

type Row = { id: string; name: string; breadcrumbs_json: unknown };

function buildTranslateInput(productName: string, hints: string[]): string {
  const n = productName.trim();
  if (!hints.length) return n;
  return `${hints.join(' · ')}\n${n}`;
}

function extractEnProductName(translated: string, hadHints: boolean): string {
  const t = translated.trim();
  if (!hadHints) return t;
  const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2) return lines[lines.length - 1] ?? t;
  return t;
}

function parseArgs(argv: string[]) {
  let dryRun = false;
  let limit: number | null = null;
  let chain = SOURCE_STORE_CHAIN;
  let delayMs = 0;
  let concurrency = 3;
  let model: string | undefined;
  let fetchTimeoutMs: number | undefined;
  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    const l = arg.match(/^--limit=(\d+)$/i);
    if (l) limit = parseInt(l[1], 10);
    const c = arg.match(/^--chain=(.+)$/i);
    if (c) chain = c[1].trim().toLowerCase();
    const d = arg.match(/^--delay-ms=(\d+)$/i);
    if (d) delayMs = parseInt(d[1], 10);
    const n = arg.match(/^--concurrency=(\d+)$/i);
    if (n) concurrency = Math.min(8, Math.max(1, parseInt(n[1], 10)));
    const m = arg.match(/^--model=(.+)$/i);
    if (m) model = m[1].trim();
    const t = arg.match(/^--timeout-ms=(\d+)$/i);
    if (t) fetchTimeoutMs = parseInt(t[1], 10);
  }
  return { dryRun, limit, chain, delayMs, concurrency, model, fetchTimeoutMs };
}

function pgSsl(url: string) {
  return url.includes('sslmode=require') || url.includes('neon.tech')
    ? { rejectUnauthorized: true as const }
    : undefined;
}

const SELECT_PENDING_SQL =
  'SELECT id::text, name, breadcrumbs_json FROM public.retailer_catalog_products ' +
  'WHERE lower(trim(store_chain)) = lower($1) AND en_name IS NULL AND name IS NOT NULL ' +
  "AND trim(name) != '' ORDER BY last_seen_at DESC NULLS LAST, name";

/**
 * Bounded parallelism without `p-limit` — that package triggers tsx ERR_INVALID_URL_SCHEME
 * on Windows with this project's tsconfig path aliases.
 */
async function runPool<T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  if (concurrency < 2) {
    for (const item of items) await fn(item);
    return;
  }
  let next = 0;
  const worker = async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) break;
      await fn(items[i]);
    }
  };
  const n = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: n }, () => worker()));
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(
      'Usage: npx tsx scripts/aldi/backfillEnNames.ts [--dry-run] [--limit=N] [--chain=aldi] [--delay-ms=0] [--concurrency=3] [--model=madlad] [--timeout-ms=120000]'
    );
    return;
  }

  const { dryRun, limit, chain, delayMs, concurrency, model, fetchTimeoutMs } =
    parseArgs(argv);

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }

  const client = new pg.Client({
    connectionString: databaseUrl,
    ssl: pgSsl(databaseUrl),
  });
  await client.connect();

  const sleep = (ms: number) =>
    new Promise((r) => {
      setTimeout(r, ms);
    });

  try {
    const sel = await client.query(SELECT_PENDING_SQL, [chain]);
    let pending = sel.rows as Row[];
    if (limit != null) pending = pending.slice(0, limit);

    const total = pending.length;
    const timeoutLabel =
      fetchTimeoutMs ??
      (Number(process.env.FREE_AI_FETCH_TIMEOUT_MS?.trim()) || 120_000);
    console.log(
      `Backfill en_name (Free.ai): ${total} rows · chain=${chain} · concurrency=${concurrency} · delayMs=${delayMs} · fetchTimeoutMs=${timeoutLabel} · dryRun=${dryRun}`
    );

    let updated = 0;
    let failed = 0;
    let seq = 0;

    await runPool(pending, concurrency, async (row) => {
      const n = ++seq;
      const label = row.name.length > 56 ? `${row.name.slice(0, 56)}…` : row.name;
      console.log(`[${n}/${total}] translate → ${label}`);

      const hints = englishHintsFromBreadcrumbsJson(row.breadcrumbs_json);
      const input = buildTranslateInput(row.name, hints);
      const hadHints = hints.length > 0;

      try {
        const rawOut = await freeAiTranslate(input, {
          source: hadHints ? 'auto' : 'hu',
          target: 'en',
          model,
          timeoutMs: fetchTimeoutMs,
        });
        const enName = extractEnProductName(rawOut, hadHints);
        if (!enName) return;

        if (dryRun) {
          updated += 1;
          const short =
            enName.length > 72 ? `${enName.slice(0, 72)}…` : enName;
          console.log(`[${n}/${total}] dry-run ok → ${short}`);
          return;
        }
        await client.query(
          'UPDATE public.retailer_catalog_products SET en_name = $1, en_name_at = now() ' +
            'WHERE id = $2::uuid AND lower(trim(store_chain)) = lower($3)',
          [enName, row.id, chain]
        );
        updated += 1;
        const short =
          enName.length > 72 ? `${enName.slice(0, 72)}…` : enName;
        console.log(`[${n}/${total}] ok → ${short}`);
      } catch (e) {
        failed += 1;
        console.error(`[en_name] id=${row.id} name=${row.name.slice(0, 60)}…`, e);
      }

      if (delayMs > 0) await sleep(delayMs);
    });

    console.log(
      dryRun
        ? `Dry-run: would set en_name for ${updated} rows`
        : `Updated en_name for ${updated} rows; failures: ${failed}`
    );
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
