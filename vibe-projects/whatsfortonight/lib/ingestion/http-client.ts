import { assertScrapeAllowed } from './env';

/**
 * Minimal concurrency limiter (same idea as p-limit). We avoid importing `p-limit`
 * here because tsx's path resolver mishandles that package's subpath `#imports`
 * (ERR_INVALID_URL_SCHEME on Windows with tsconfig paths `@/*`).
 */
/** Same idea as p-limit; safe under tsx on Windows (see file header). */
export function createConcurrencyLimit(concurrency: number) {
  const queue: Array<() => void> = [];
  let activeCount = 0;

  const tryRun = () => {
    while (activeCount < concurrency && queue.length > 0) {
      const job = queue.shift();
      if (job) job();
    }
  };

  return function runLimited<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const run = () => {
        activeCount += 1;
        fn()
          .then(resolve, reject)
          .finally(() => {
            activeCount -= 1;
            tryRun();
          });
      };
      queue.push(run);
      tryRun();
    });
  };
}

export const RETAIL_FETCH_UA =
  process.env.RETAIL_FETCH_USER_AGENT?.trim() ||
  'WhatsForTonight/0.1 (+https://github.com; Aldi HU catalog ingestion; respectful; low rate)';

const DEFAULT_MIN_GAP_MS = 2000;
const DEFAULT_MAX_GAP_MS = 5000;
const DEFAULT_CONCURRENCY = 2;
const MAX_CONSECUTIVE_HARD_FAILURES = 5;

function jitterDelayMs(minOverride?: number, maxOverride?: number): number {
  const min =
    minOverride ??
    (Number(process.env.RETAIL_FETCH_MIN_GAP_MS) || DEFAULT_MIN_GAP_MS);
  const max =
    maxOverride ??
    (Number(process.env.RETAIL_FETCH_MAX_GAP_MS) || DEFAULT_MAX_GAP_MS);
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export type FetchTextResult =
  | { ok: true; status: number; url: string; body: string }
  | { ok: false; status: number; url: string; error: string };

export class RetailFetchCircuitOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetailFetchCircuitOpenError';
  }
}

export type RetailHttpClient = {
  fetchText(url: string, init?: RequestInit): Promise<FetchTextResult>;
  getConsecutiveFailures(): number;
  resetCircuit(): void;
};

function isCircuitWorthy(status: number): boolean {
  return status === 403 || status === 429 || status >= 500;
}

/**
 * Conservative HTTP client: 2–5s jitter between requests, concurrency 1–2,
 * exponential backoff on 429/5xx, circuit opens after repeated 403/429/5xx.
 */
export function createRetailHttpClient(options?: {
  concurrency?: number;
  /** Override env RETAIL_FETCH_*_GAP_MS for this client instance */
  minGapMs?: number;
  maxGapMs?: number;
}): RetailHttpClient {
  const concurrency = options?.concurrency ?? DEFAULT_CONCURRENCY;
  const gapMin = options?.minGapMs;
  const gapMax = options?.maxGapMs;
  const limit = createConcurrencyLimit(concurrency);
  let consecutiveHardFailures = 0;

  async function fetchText(url: string, init?: RequestInit): Promise<FetchTextResult> {
    return limit(async () => {
      assertScrapeAllowed();
      if (consecutiveHardFailures >= MAX_CONSECUTIVE_HARD_FAILURES) {
        throw new RetailFetchCircuitOpenError(
          `Circuit open: ${consecutiveHardFailures} consecutive HTTP failures. Stop crawl.`
        );
      }

      await sleep(jitterDelayMs(gapMin, gapMax));

      const maxAttempts = 5;
      let attempt = 0;
      let backoff = 1500;

      while (attempt < maxAttempts) {
        attempt += 1;
        try {
          const res = await fetch(url, {
            ...init,
            headers: {
              Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
              'Accept-Language': 'hu-HU,hu;q=0.9,en;q=0.8',
              'User-Agent': RETAIL_FETCH_UA,
              ...(init?.headers as Record<string, string>),
            },
            redirect: 'follow',
          });

          const status = res.status;

          if (res.ok) {
            const body = await res.text();
            consecutiveHardFailures = 0;
            return { ok: true, status, url: res.url, body };
          }

          if (status === 403) {
            consecutiveHardFailures += 1;
            return {
              ok: false,
              status,
              url: res.url,
              error: 'Forbidden (403) — not retrying aggressively',
            };
          }

          if (status === 429 || status >= 500) {
            consecutiveHardFailures += 1;
            if (consecutiveHardFailures >= MAX_CONSECUTIVE_HARD_FAILURES) {
              throw new RetailFetchCircuitOpenError(
                'Too many consecutive errors (429/5xx). Aborting crawl.'
              );
            }
            await sleep(backoff);
            backoff = Math.min(backoff * 2, 60_000);
            continue;
          }

          if (isCircuitWorthy(status)) {
            consecutiveHardFailures += 1;
          }
          return { ok: false, status, url: res.url, error: `HTTP ${status}` };
        } catch (e) {
          consecutiveHardFailures += 1;
          if (e instanceof RetailFetchCircuitOpenError) throw e;
          if (consecutiveHardFailures >= MAX_CONSECUTIVE_HARD_FAILURES) {
            throw new RetailFetchCircuitOpenError(
              `Circuit open after network error: ${e instanceof Error ? e.message : String(e)}`
            );
          }
          await sleep(backoff);
          backoff = Math.min(backoff * 2, 60_000);
        }
      }

      return { ok: false, status: 0, url, error: 'Max retries exceeded' };
    });
  }

  return {
    fetchText,
    getConsecutiveFailures: () => consecutiveHardFailures,
    resetCircuit: () => {
      consecutiveHardFailures = 0;
    },
  };
}
