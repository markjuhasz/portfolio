import { existsSync, statSync } from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type { PrismaClient } from "@prisma/client";
import { writeEvidenceGraphStaging } from "@db/evidence-graph-sync";
import {
  isOpenVikingAllowedInCurrentMode,
  openVikingFetch,
  openVikingRequestHeaders,
  resolveOpenVikingBaseUrl,
  type OpenVikingHttpOpts
} from "@ai/openviking-endpoint";
import { ingestLocalDirectoryToOpenVikingHttp } from "@ai/openviking-directory-ingest";
import { parseEvidenceGraphUri } from "@web/lib/evidence-chain-chat";

export type { OpenVikingHttpOpts };

/** Reserved for per-request OpenViking options; currently empty (single `OPENVIKING_URL` only). */
export function openVikingOptsFromRequest(_request: Request): OpenVikingHttpOpts {
  return {};
}

const MAX_HITS = 8;
const MAX_CHARS_PER_HIT = 700;
const MAX_CHARS_PER_HIT_FULL = 3500;

/** Project-scoped Viking URI prefix; used to validate proxy reads. */
export function openVikingProjectResourcePrefix(projectId: string): string {
  return `viking://resources/ux-platform/${projectId}/`;
}

const VIKING_RESOURCES_URI_PREFIX = "viking://resources/";

let cachedWorkspaceRoot: string | null | undefined;

/**
 * Resolves `OPENVIKING_WORKSPACE` to a directory that contains `viking/default/resources`.
 * Tries absolute path, cwd-relative, and monorepo roots (Next often runs with cwd `apps/web`).
 */
export function getResolvedOpenVikingWorkspaceRoot(): string | null {
  if (cachedWorkspaceRoot !== undefined) return cachedWorkspaceRoot;
  const raw = process.env.OPENVIKING_WORKSPACE?.trim();
  if (!raw) {
    cachedWorkspaceRoot = null;
    return null;
  }
  const candidates = [
    path.resolve(raw),
    path.resolve(process.cwd(), raw),
    path.resolve(process.cwd(), "..", raw),
    path.resolve(process.cwd(), "..", "..", raw)
  ];
  for (const c of candidates) {
    try {
      const resources = path.join(c, "viking", "default", "resources");
      if (existsSync(resources) && statSync(resources).isDirectory()) {
        cachedWorkspaceRoot = path.resolve(c);
        return cachedWorkspaceRoot;
      }
    } catch {
      /* continue */
    }
  }
  cachedWorkspaceRoot = null;
  return null;
}

/** True if URI maps under local `viking/default/resources` (path traversal–safe). */
export function isVikingUriUnderLocalWorkspace(uri: string): boolean {
  const root = getResolvedOpenVikingWorkspaceRoot();
  if (!root) return false;
  const u = uri.trim();
  if (!u.startsWith(VIKING_RESOURCES_URI_PREFIX)) return false;
  const rel = u.slice(VIKING_RESOURCES_URI_PREFIX.length).replace(/^\/+/, "");
  const segments = rel.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some(s => s === ".." || s === ".")) return false;
  const base = path.join(root, "viking", "default", "resources");
  const target = path.resolve(base, ...segments);
  const relToBase = path.relative(base, target);
  if (relToBase.startsWith("..") || path.isAbsolute(relToBase)) return false;
  return true;
}

export function isVikingUriInProject(projectId: string, uri: string): boolean {
  const u = uri.trim();
  if (u.startsWith(openVikingProjectResourcePrefix(projectId))) return true;
  // OpenViking `find` often returns roots as `viking://resources/<rootId>/...` (no `ux-platform/`).
  // When that root id matches the app project id, treat it as in-scope for proxy reads.
  const shortRoot = `viking://resources/${projectId}/`;
  if (u.startsWith(shortRoot)) return true;
  // Resource bundle ids often differ from Prisma project id; allow any URI that maps to local workspace.
  if (isVikingUriUnderLocalWorkspace(u)) return true;
  return false;
}

/**
 * When `storage.workspace` from ov.conf is set as `OPENVIKING_WORKSPACE` (the OpenViking workspace root,
 * e.g. repo `openviking/.workspace`), read the raw file from disk if HTTP `content/read` returns empty L2 text.
 */
export async function tryReadVikingUriFromWorkspaceDisk(uri: string): Promise<string | null> {
  const root = getResolvedOpenVikingWorkspaceRoot();
  if (!root) return null;
  const u = uri.trim();
  if (!u.startsWith(VIKING_RESOURCES_URI_PREFIX)) return null;
  const rel = u.slice(VIKING_RESOURCES_URI_PREFIX.length).replace(/^\/+/, "");
  const segments = rel.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some(s => s === ".." || s === ".")) return null;
  const base = path.join(root, "viking", "default", "resources");
  const target = path.resolve(base, ...segments);
  const relToBase = path.relative(base, target);
  if (relToBase.startsWith("..") || path.isAbsolute(relToBase)) return null;
  try {
    const st = await fs.stat(target);
    if (!st.isFile()) return null;
    const buf = await fs.readFile(target, "utf8");
    return buf.replace(/\r\n/g, "\n");
  } catch {
    return null;
  }
}

/** HTTP L2 read, then optional disk fallback when the API returns an empty string. */
export async function openVikingContentReadResilient(
  uri: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<string> {
  let text = await openVikingContentRead(uri, httpOpts);
  if (typeof text === "string" && text.trim().length > 0) return text;
  const disk = await tryReadVikingUriFromWorkspaceDisk(uri);
  return disk ?? (typeof text === "string" ? text : "");
}

/** L2 file text via OpenViking HTTP API (`GET /api/v1/content/read`). */
export async function openVikingContentRead(
  uri: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<string> {
  const enc = encodeURIComponent(uri);
  const json = await ovGet(`/api/v1/content/read?uri=${enc}`, httpOpts);
  const r = unwrapResult(json);
  if (typeof r === "string") return r;
  if (r == null) return "";
  return typeof r === "object" ? JSON.stringify(r) : String(r);
}

export type OpenVikingFsEntry = {
  name?: string;
  uri?: string;
  isDir?: boolean;
};

/** Directory listing via OpenViking (`GET /api/v1/fs/ls`). */
export async function openVikingFsLs(
  dirUri: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<OpenVikingFsEntry[]> {
  const normalized = dirUri.replace(/\/?$/, "/");
  const enc = encodeURIComponent(normalized);
  const json = await ovGet(`/api/v1/fs/ls?uri=${enc}`, httpOpts);
  const r = unwrapResult(json);
  if (!Array.isArray(r)) return [];
  return r as OpenVikingFsEntry[];
}

export type OpenVikingHit = {
  uri?: string;
  path?: string;
  score?: number;
  snippet?: string;
  text?: string;
  content?: string;
  summary?: string;
  [key: string]: unknown;
};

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

async function ovGet(pathname: string, httpOpts?: OpenVikingHttpOpts): Promise<any> {
  const res = await openVikingFetch(`${resolveOpenVikingBaseUrl()}${pathname}`, {
    headers: openVikingRequestHeaders()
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

export function isOpenVikingEnabled(): boolean {
  if (!isOpenVikingAllowedInCurrentMode()) return false;
  const v = (process.env.OPENVIKING_ENABLED ?? "").toLowerCase().trim();
  return v === "true" || v === "1" || v === "yes";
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

export function openVikingProjectTargetUri(projectId: string): string {
  return `viking://resources/ux-platform/${projectId}/`;
}

export function openVikingSynthesisTargetUri(projectId: string, jobId: string): string {
  return `viking://resources/ux-platform/${projectId}/synthesis/${jobId}/`;
}

export function openVikingInterviewTargetUri(
  projectId: string,
  interviewId: string
): string {
  return `viking://resources/ux-platform/${projectId}/interviews/${interviewId}/`;
}

/** Canonical evidence graph URI (same as worker `evidenceGraphTargetUri`). */
export function openVikingEvidenceGraphTargetUri(projectId: string): string {
  return `viking://resources/ux-platform/${projectId}/evidence-graph/`;
}

/** Postgres-backed memory digest + activity events (see worker `syncProjectMemoryToOpenViking`). */
export function openVikingMemoryTargetUri(projectId: string): string {
  return `viking://resources/ux-platform/${projectId}/memory/`;
}

/** Compact entity stubs (interviews / participants meta). */
export function openVikingEntitiesTargetUri(projectId: string): string {
  return `viking://resources/ux-platform/${projectId}/entities/`;
}

/** OpenViking L1 overview for an arbitrary resource URI (e.g. memory subtree only). */
export async function openVikingOverviewAtTarget(
  targetUri: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<string> {
  const enc = encodeURIComponent(targetUri);
  const json = await ovGet(`/api/v1/content/overview?uri=${enc}`, httpOpts);
  const r = unwrapResult(json);
  return typeof r === "string" ? r : JSON.stringify(r);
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

async function prepareStagingDir(...segments: string[]): Promise<string> {
  const base = path.join(os.tmpdir(), "ux-platform-openviking", ...segments);
  await fs.mkdir(base, { recursive: true });
  return base;
}

/**
 * Rebuild OpenViking evidence-graph from Postgres (web/worker parity).
 * No-op when OpenViking is disabled or unhealthy.
 */
export async function syncProjectEvidenceGraphFromDb(
  prisma: PrismaClient,
  projectId: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<{ ok: boolean; error?: string }> {
  if (!isOpenVikingEnabled()) return { ok: false, error: "disabled" };
  if (!(await openVikingHealth(httpOpts))) return { ok: false, error: "unhealthy" };
  let staging: string | undefined;
  try {
    staging = await prepareStagingDir("evidence-graph", projectId, `web-${Date.now()}`);
    await writeEvidenceGraphStaging(prisma, projectId, staging);
    await addResourceDirectory(
      staging,
      openVikingEvidenceGraphTargetUri(projectId),
      httpOpts
    );
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    if (staging) {
      await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
    }
  }
}

function extractHits(findRes: unknown): OpenVikingHit[] {
  if (!findRes || typeof findRes !== "object") return [];
  if (Array.isArray(findRes)) return findRes as OpenVikingHit[];
  const obj = findRes as Record<string, unknown>;
  for (const key of [
    "resources",
    "memories",
    "hits",
    "results",
    "items",
    "documents",
    "matches"
  ]) {
    if (Array.isArray(obj[key])) return obj[key] as OpenVikingHit[];
  }
  return [];
}

export async function openVikingFindAtTarget(
  target: string,
  query: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<OpenVikingHit[]> {
  const json = await ovPost(
    "/api/v1/search/find",
    {
      query: query.slice(0, 4000),
      target_uri: target
    },
    httpOpts
  );
  const unwrapped = unwrapResult(json);
  return extractHits(unwrapped).slice(0, MAX_HITS);
}

/** Merge duplicate hits that point at the same evidence-graph file (re-ingest safety net). */
export function dedupeOpenVikingHitsByCanonicalId(hits: OpenVikingHit[]): OpenVikingHit[] {
  const byKey = new Map<string, OpenVikingHit>();
  for (const h of hits) {
    const uri =
      typeof h.uri === "string" ? h.uri : typeof h.path === "string" ? h.path : "";
    const parsed = parseEvidenceGraphUri(uri);
    const key = parsed ? `${parsed.kind}:${parsed.id}` : uri || JSON.stringify(h);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, h);
      continue;
    }
    const scoreA = typeof h.score === "number" ? h.score : -1;
    const scoreB = typeof prev.score === "number" ? prev.score : -1;
    if (scoreA >= scoreB) byKey.set(key, h);
  }
  return [...byKey.values()];
}

export async function openVikingFindScoped(
  projectId: string,
  query: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<OpenVikingHit[]> {
  return openVikingFindAtTarget(
    openVikingProjectTargetUri(projectId),
    query,
    httpOpts
  );
}

export async function openVikingOverviewScoped(
  projectId: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<string> {
  return openVikingOverviewAtTarget(openVikingProjectTargetUri(projectId), httpOpts);
}

function compactHitForPrompt(hit: OpenVikingHit): string {
  const uri = typeof hit.uri === "string" ? hit.uri : typeof hit.path === "string" ? hit.path : "";
  const parts: string[] = [];
  if (uri) parts.push(`uri:${uri}`);
  const score = typeof hit.score === "number" ? hit.score : null;
  if (score != null) parts.push(`score:${score.toFixed(3)}`);
  for (const k of ["snippet", "text", "content", "summary", "title", "abstract"] as const) {
    const v = hit[k];
    if (typeof v === "string" && v.trim()) {
      parts.push(`${k}:${v.replace(/\s+/g, " ").trim().slice(0, 240)}`);
      break;
    }
  }
  return parts.length > 0 ? parts.join(" | ") : "(hit)";
}

export function formatFindContext(
  hits: OpenVikingHit[],
  opts?: { maxCharsPerHit?: number }
): string {
  if (hits.length === 0) {
    return "No OpenViking hits for this query in the project scope.";
  }
  const cap = opts?.maxCharsPerHit ?? MAX_CHARS_PER_HIT;
  return hits
    .map((hit, idx) => {
      const uri = typeof hit.uri === "string" ? hit.uri : typeof hit.path === "string" ? hit.path : "(unknown)";
      const raw =
        (typeof hit.snippet === "string" && hit.snippet) ||
        (typeof hit.text === "string" && hit.text) ||
        (typeof hit.content === "string" && hit.content) ||
        (typeof hit.summary === "string" && hit.summary) ||
        compactHitForPrompt(hit);
      const excerpt = raw.replace(/\s+/g, " ").trim().slice(0, cap);
      const score = typeof hit.score === "number" ? ` score=${hit.score.toFixed(3)}` : "";
      return `${idx + 1}. ${uri}${score}\n${excerpt}`;
    })
    .join("\n\n");
}

export { MAX_CHARS_PER_HIT, MAX_CHARS_PER_HIT_FULL, MAX_HITS };

