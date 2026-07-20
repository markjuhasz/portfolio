import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PROBE_TIMEOUT_MS = 3000;

/**
 * Lightweight, well-known public endpoints that are extremely cheap to hit and
 * almost always up. We treat the container as "online" if ANY of these
 * succeeds, and "isolated" only if ALL of them fail (or time out). That way
 * a single transient blip won't lie about isolation.
 */
const PROBE_TARGETS = [
  // Cloudflare trace — small text response, no auth, low overhead.
  "https://1.1.1.1/cdn-cgi/trace",
  // Google's connectivity check — returns HTTP 204 with empty body.
  "https://www.gstatic.com/generate_204",
  // IANA reserved example domain — generic HTML, useful as a third opinion.
  "https://example.com/"
] as const;

type ProbeResult = {
  url: string;
  ok: boolean;
  status?: number;
  durationMs: number;
  error?: string;
};

async function probe(url: string): Promise<ProbeResult> {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    });
    const durationMs = Date.now() - start;
    // Any HTTP response (including redirects) means egress works.
    return { url, ok: true, status: res.status, durationMs };
  } catch (err) {
    return {
      url,
      ok: false,
      durationMs: Date.now() - start,
      error: err instanceof Error ? err.message : "request failed"
    };
  }
}

export async function GET() {
  const startedAt = Date.now();
  const results = await Promise.all(PROBE_TARGETS.map(probe));
  const reachable = results.some(r => r.ok);

  return NextResponse.json(
    {
      // `isolated` is the headline answer for the UI: true when no probe got
      // through (so the container appears cut off from the public internet).
      isolated: !reachable,
      reachable,
      checkedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - startedAt,
      timeoutMs: PROBE_TIMEOUT_MS,
      probes: results
    },
    { status: 200 }
  );
}
