import fs from "fs/promises";
import path from "path";
import os from "os";
import { randomUUID } from "crypto";
import {
  isOpenVikingAllowedInCurrentMode,
  openVikingFetch,
  openVikingRequestHeaders,
  resolveOpenVikingBaseUrl,
  type OpenVikingHttpOpts
} from "@ai/openviking-endpoint";
import { ingestLocalDirectoryToOpenVikingHttp } from "@ai/openviking-directory-ingest";

export type { OpenVikingHttpOpts };

export function isOpenVikingEnabled(): boolean {
  if (!isOpenVikingAllowedInCurrentMode()) return false;
  const v = (process.env.OPENVIKING_ENABLED ?? "").toLowerCase().trim();
  return v === "true" || v === "1" || v === "yes";
}

function unwrapResult(json: any): any {
  if (json == null) return json;
  if (typeof json?.result !== "undefined") return json.result;
  return json;
}

async function ovPost(
  pathname: string,
  body: unknown,
  httpOpts?: OpenVikingHttpOpts
): Promise<any> {
  const res = await openVikingFetch(`${resolveOpenVikingBaseUrl()}${pathname}`, {
    method: "POST",
    headers: openVikingRequestHeaders(),
    body: JSON.stringify(body)
  });
  const text = await res.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`OpenViking ${pathname}: non-JSON (${res.status})`);
  }
  if (!res.ok || json?.status === "error") {
    throw new Error(`OpenViking ${pathname}: ${JSON.stringify(json)}`);
  }
  return json;
}

export async function openVikingHealth(httpOpts?: OpenVikingHttpOpts): Promise<boolean> {
  try {
    const res = await openVikingFetch(`${resolveOpenVikingBaseUrl()}/health`, {
      headers: openVikingRequestHeaders()
    });
    if (!res.ok) return false;
    const j = (await res.json().catch(() => ({}))) as { status?: string };
    return j?.status === "ok";
  } catch {
    return false;
  }
}

async function addResourceDirectory(
  absDir: string,
  targetVikingUri: string,
  _httpOpts?: OpenVikingHttpOpts
): Promise<string> {
  return ingestLocalDirectoryToOpenVikingHttp({
    baseUrl: resolveOpenVikingBaseUrl(),
    fetchImpl: openVikingFetch,
    absDir,
    targetVikingUri,
    wait: true
  });
}

async function openVikingFind(
  query: string,
  targetUri: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<any> {
  const json = await ovPost(
    "/api/v1/search/find",
    { query, target_uri: targetUri },
    httpOpts
  );
  return unwrapResult(json);
}

function autolinkTargetUri(projectId: string, sessionId: string): string {
  return `viking://resources/ux-platform/${projectId}/autolink/${sessionId}/`;
}

function extractHits(findRes: any): any[] {
  if (!findRes || typeof findRes !== "object") return [];
  if (Array.isArray(findRes)) return findRes;
  for (const k of ["hits", "results", "items", "documents", "matches"]) {
    if (Array.isArray(findRes[k])) return findRes[k];
  }
  return [];
}

function uriFromHit(hit: any): string {
  if (typeof hit === "string") return hit;
  return (
    hit?.uri ??
    hit?.path ??
    hit?.resource_uri ??
    hit?.resource?.uri ??
    hit?.resource_path ??
    ""
  );
}

const HL_FILE_RE = /hl_([a-zA-Z0-9_-]+)\.txt/;

/**
 * Optional second-stage narrowing: ingest one file per highlight, run OpenViking `find`,
 * return highlights ordered by hit order. IDs are still validated against `allowedIds`.
 */
export async function narrowHighlightsWithOpenViking(
  projectId: string,
  queryText: string,
  highlights: { id: string; quoteText: string }[],
  allowedIds: Set<string>,
  httpOpts?: OpenVikingHttpOpts
): Promise<{ id: string; quoteText: string }[] | null> {
  if (!isOpenVikingEnabled()) return null;
  if (highlights.length === 0) return null;
  if (!(await openVikingHealth(httpOpts))) return null;

  const sessionId = randomUUID();
  const staging = path.join(
    os.tmpdir(),
    "ux-platform-openviking",
    "autolink",
    projectId,
    sessionId
  );
  await fs.mkdir(staging, { recursive: true });

  try {
    const capped = highlights.slice(0, 200);
    for (const h of capped) {
      const safe = h.quoteText.slice(0, 8000);
      await fs.writeFile(path.join(staging, `hl_${h.id}.txt`), safe, "utf8");
    }
    const target = autolinkTargetUri(projectId, sessionId);
    await addResourceDirectory(staging, target, httpOpts);

    const findRes = await openVikingFind(queryText.slice(0, 4000), target, httpOpts);
    const hits = extractHits(findRes);
    const orderedIds: string[] = [];
    const seen = new Set<string>();
    for (const hit of hits) {
      const u = uriFromHit(hit);
      const m = typeof u === "string" ? u.match(HL_FILE_RE) : null;
      if (!m?.[1]) continue;
      const id = m[1];
      if (!allowedIds.has(id) || seen.has(id)) continue;
      seen.add(id);
      orderedIds.push(id);
    }

    if (orderedIds.length === 0) return null;

    const byId = new Map(highlights.map(h => [h.id, h]));
    const out: { id: string; quoteText: string }[] = [];
    for (const id of orderedIds) {
      const row = byId.get(id);
      if (row) out.push(row);
    }
    for (const h of highlights) {
      if (!seen.has(h.id)) out.push(h);
    }
    return out;
  } catch (e) {
    console.warn("[openviking] autolink narrow failed:", e);
    return null;
  } finally {
    await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}
