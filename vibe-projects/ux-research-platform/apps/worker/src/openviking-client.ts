import fs from "fs/promises";
import path from "path";
import os from "os";
import type { PrismaClient } from "@prisma/client";
import {
  writeEvidenceGraphStaging,
  type EvidenceChainIndex
} from "@ux-platform/db/src/evidence-graph-sync";
import {
  OPENVIKING_WORKBENCH_NODE_OUTPUTS_JSON_MAX,
  OPENVIKING_WORKBENCH_SUMMARY_JSON_MAX
} from "@ux-platform/db/src/openviking-memory-caps";
import {
  isOpenVikingAllowedInCurrentMode,
  openVikingRequestHeaders
} from "@ux-platform/ai";
import { ingestLocalDirectoryToOpenVikingHttp } from "../../../packages/ai/dist/openviking-directory-ingest.js";
import { getOpenVikingBaseUrlForWorkerJob } from "./openviking-context.js";
import { openVikingFetchLong } from "./openviking-node-fetch.js";

export function isOpenVikingEnabled(): boolean {
  if (!isOpenVikingAllowedInCurrentMode()) return false;
  const v = (process.env.OPENVIKING_ENABLED ?? "").toLowerCase().trim();
  return v === "true" || v === "1" || v === "yes";
}

/** True when API requests should include auth (OpenViking returns UNAUTHENTICATED without it when auth is enabled). */
export function isOpenVikingApiKeyConfigured(): boolean {
  return Boolean(process.env.OPENVIKING_API_KEY?.trim());
}

export function openVikingBaseUrl(): string {
  return getOpenVikingBaseUrlForWorkerJob();
}

function unwrapResult(json: any): any {
  if (json == null) return json;
  if (typeof json?.result !== "undefined") return json.result;
  return json;
}

async function ovPost(pathname: string, body: unknown): Promise<any> {
  const res = await openVikingFetchLong(`${getOpenVikingBaseUrlForWorkerJob()}${pathname}`, {
    method: "POST",
    headers: openVikingRequestHeaders(),
    body: JSON.stringify(body)
  });
  const text = await res.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`OpenViking ${pathname}: non-JSON (${res.status}): ${text.slice(0, 240)}`);
  }
  if (!res.ok || json?.status === "error") {
    throw new Error(`OpenViking ${pathname}: ${JSON.stringify(json)}`);
  }
  return json;
}

async function ovGet(pathname: string): Promise<any> {
  const res = await openVikingFetchLong(`${getOpenVikingBaseUrlForWorkerJob()}${pathname}`, {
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

export async function openVikingHealth(): Promise<boolean> {
  try {
    const res = await openVikingFetchLong(`${getOpenVikingBaseUrlForWorkerJob()}/health`, {
      headers: openVikingRequestHeaders()
    });
    if (!res.ok) return false;
    const j = (await res.json().catch(() => ({}))) as { status?: string };
    return j?.status === "ok";
  } catch {
    return false;
  }
}

/**
 * Ingest a local directory into viking:// at URI `targetVikingUri`.
 * Uses zip → temp_upload → `temp_file_id` + `to` so HTTP OpenViking accepts the payload from Dockerized workers
 * (direct `path` is rejected for remote HTTP callers).
 */
export async function addResourceDirectory(absDir: string, targetVikingUri: string): Promise<string> {
  return ingestLocalDirectoryToOpenVikingHttp({
    baseUrl: getOpenVikingBaseUrlForWorkerJob(),
    fetchImpl: openVikingFetchLong,
    absDir,
    targetVikingUri,
    wait: true
  });
}

export async function openVikingFind(query: string, targetUri?: string): Promise<any> {
  const body: Record<string, unknown> = { query };
  if (targetUri) body.target_uri = targetUri;
  const json = await ovPost("/api/v1/search/find", body);
  return unwrapResult(json);
}

export async function contentAbstract(uri: string): Promise<string> {
  const enc = encodeURIComponent(uri);
  const json = await ovGet(`/api/v1/content/abstract?uri=${enc}`);
  const r = unwrapResult(json);
  return typeof r === "string" ? r : JSON.stringify(r);
}

export async function contentOverview(uri: string): Promise<string> {
  const enc = encodeURIComponent(uri);
  const json = await ovGet(`/api/v1/content/overview?uri=${enc}`);
  const r = unwrapResult(json);
  return typeof r === "string" ? r : JSON.stringify(r);
}

export async function prepareStagingDir(...segments: string[]): Promise<string> {
  const base = path.join(os.tmpdir(), "ux-platform-openviking", ...segments);
  await fs.mkdir(base, { recursive: true });
  return base;
}

export async function writeUtf8File(filePath: string, content: string): Promise<void> {
  await fs.writeFile(filePath, content, "utf8");
}

export function synthesisTargetUri(projectId: string, jobId: string): string {
  return `viking://resources/ux-platform/${projectId}/synthesis/${jobId}/`;
}

export function interviewTargetUri(projectId: string, interviewId: string): string {
  return `viking://resources/ux-platform/${projectId}/interviews/${interviewId}/`;
}

/** Canonical project-scoped evidence graph (chunks → observations → recommendations). Rebuilt from Postgres. */
export function evidenceGraphTargetUri(projectId: string): string {
  return `viking://resources/ux-platform/${projectId}/evidence-graph/`;
}

export type { EvidenceChainIndex };

/**
 * Full rebuild of the canonical evidence graph for OpenViking from Postgres.
 * Uses stable paths under `evidence-graph/` so re-ingest updates the same logical documents.
 */
export async function syncProjectEvidenceGraph(
  prisma: PrismaClient,
  projectId: string,
  options?: { queryText?: string }
): Promise<OpenVikingSynthesisTrace> {
  const t0 = Date.now();
  const trace: OpenVikingSynthesisTrace = {
    targetRoot: "",
    startedAt: new Date().toISOString()
  };
  let staging: string | undefined;
  const queryText = (options?.queryText ?? "research evidence observations").slice(0, 4000);
  try {
    if (!(await openVikingHealth())) {
      trace.error = "health_check_failed";
      trace.finishedAt = new Date().toISOString();
      trace.durationMs = Date.now() - t0;
      return trace;
    }

    staging = await prepareStagingDir("evidence-graph", projectId, `sync-${Date.now()}`);
    trace.stagingDir = staging;

    await writeEvidenceGraphStaging(prisma, projectId, staging);

    const target = evidenceGraphTargetUri(projectId);
    trace.ingestToUri = target;
    trace.targetRoot = await addResourceDirectory(staging, target);
    await rmStagingQuiet(staging);
    staging = undefined;
    trace.stagingDir = undefined;

    const [abs, ov, findRes] = await Promise.all([
      contentAbstract(trace.targetRoot).catch(e => `abstract_error:${e instanceof Error ? e.message : String(e)}`),
      contentOverview(trace.targetRoot).catch(e => `overview_error:${e instanceof Error ? e.message : String(e)}`),
      openVikingFind(queryText, trace.targetRoot).catch(e => ({
        error: e instanceof Error ? e.message : String(e)
      }))
    ]);

    trace.abstract = abs;
    trace.overview = ov;
    trace.find = findRes;
    trace.finishedAt = new Date().toISOString();
    trace.durationMs = Date.now() - t0;
    console.info("[openviking] evidence graph synced", trace.targetRoot);
    return trace;
  } catch (e) {
    await rmStagingQuiet(staging);
    trace.stagingDir = undefined;
    trace.error = e instanceof Error ? e.message : String(e);
    trace.finishedAt = new Date().toISOString();
    trace.durationMs = Date.now() - t0;
    console.warn("[openviking] syncProjectEvidenceGraph failed:", e);
    logOpenVikingResourcesRenameHint(trace.error ?? "");
    return trace;
  }
}

export type OpenVikingSynthesisTrace = {
  targetRoot: string;
  /**
   * Viking URI passed as OpenViking `to` when ingesting. The server may return a different
   * canonical {@link targetRoot} (`root_uri`); compare the two when debugging paths.
   */
  ingestToUri?: string;
  abstract?: string;
  overview?: string;
  find?: unknown;
  /** Present only until the worker deletes the temp staging dir (successful paths omit after cleanup). */
  stagingDir?: string;
  error?: string;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  /** Pro workbench: one OpenViking ingest per `engine.llm` node (graph node id → trace). */
  workflowLlmByNodeId?: Record<string, OpenVikingSynthesisTrace>;
  /** Pro workbench: final `workflowNodeOutputs` pack ingested for project-scoped retrieval. */
  workbenchResults?: OpenVikingSynthesisTrace;
};

export function slugifyForResourceSegment(id: string): string {
  const s = id.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/_+/g, "_");
  return (s || "node").slice(0, 80);
}

async function rmStagingQuiet(dir: string | undefined): Promise<void> {
  if (!dir) return;
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}

export async function augmentPromptWithOpenViking(args: {
  projectId: string;
  jobId: string;
  queryText: string;
  promptContext: string;
  rolePrompt: string;
  taskInstruction: string;
  /**
   * Optional path segment under `synthesis/<jobId>/` so multiple workflow LLM nodes
   * do not overwrite the same OpenViking resource (e.g. `llm-myNodeId/`).
   */
  resourceSubpath?: string;
}): Promise<{ prefix: string; trace: OpenVikingSynthesisTrace }> {
  const t0 = Date.now();
  const trace: OpenVikingSynthesisTrace = {
    targetRoot: "",
    startedAt: new Date().toISOString()
  };
  let staging: string | undefined;
  try {
    const alive = await openVikingHealth();
    if (!alive) {
      trace.error = "health_check_failed";
      trace.finishedAt = new Date().toISOString();
      trace.durationMs = Date.now() - t0;
      return { prefix: "", trace };
    }

    staging = await prepareStagingDir("synthesis", args.projectId, args.jobId);
    trace.stagingDir = staging;
    await writeUtf8File(path.join(staging, "00_role.txt"), args.rolePrompt.slice(0, 12_000));
    await writeUtf8File(path.join(staging, "01_task.txt"), args.taskInstruction.slice(0, 12_000));
    await writeUtf8File(path.join(staging, "02_context.md"), args.promptContext.slice(0, 200_000));

    const base = synthesisTargetUri(args.projectId, args.jobId);
    const sub =
      typeof args.resourceSubpath === "string" && args.resourceSubpath.trim()
        ? `${args.resourceSubpath.trim().replace(/^\/+/, "").replace(/\/+$/, "")}/`
        : "";
    const target = sub ? `${base}${sub}` : base;
    trace.ingestToUri = target;
    trace.targetRoot = await addResourceDirectory(staging, target);
    await rmStagingQuiet(staging);
    staging = undefined;
    trace.stagingDir = undefined;

    const [abs, ov, findRes] = await Promise.all([
      contentAbstract(trace.targetRoot).catch(e => `abstract_error:${e instanceof Error ? e.message : String(e)}`),
      contentOverview(trace.targetRoot).catch(e => `overview_error:${e instanceof Error ? e.message : String(e)}`),
      openVikingFind(args.queryText.slice(0, 4000), trace.targetRoot).catch(e => ({
        error: e instanceof Error ? e.message : String(e)
      }))
    ]);

    trace.abstract = abs;
    trace.overview = ov;
    trace.find = findRes;
    trace.finishedAt = new Date().toISOString();
    trace.durationMs = Date.now() - t0;

    const findLines = formatFindForPrompt(findRes);

    const prefix = [
      "=== OpenViking retrieval (compressed index; full evidence follows in standard sections) ===",
      "--- L0 abstract ---",
      abs,
      "--- L1 overview ---",
      ov,
      "--- Semantic find (scoped to this job pack) ---",
      findLines
    ].join("\n\n");

    return { prefix, trace };
  } catch (e) {
    await rmStagingQuiet(staging);
    trace.stagingDir = undefined;
    trace.error = e instanceof Error ? e.message : String(e);
    trace.finishedAt = new Date().toISOString();
    trace.durationMs = Date.now() - t0;
    console.warn("[openviking] augmentPromptWithOpenViking failed:", e);
    logOpenVikingResourcesRenameHint(trace.error ?? "");
    return { prefix: "", trace };
  }
}

/** OpenViking could not rename temp ingest dir into resources/ (perms, Docker volume, AV). */
function logOpenVikingResourcesRenameHint(message: string): void {
  const lower = message.toLowerCase();
  if (!lower.includes("failed to rename") && !lower.includes("access is denied")) return;
  console.warn(
    "[openviking] hint (resources ingest): finalize step failed — check OpenViking storage.workspace writable, Docker volume ACLs, antivirus locks, stale resources/ux-platform trees; host worker + container OV needs shared staging (docs/openviking.md Debugging)."
  );
}

function workbenchIngestLog(
  level: "info" | "warn",
  message: string,
  ctx: Record<string, unknown>
): void {
  const line = `[openviking] workbench-ingest ${message}`;
  if (level === "warn") console.warn(line, ctx);
  else console.info(line, ctx);
}

/**
 * Ingest condensed Pro workbench outputs so OpenViking indexes final themes/insights/etc.
 * Lives under `synthesis/<jobId>/workbench-results/`.
 */
export async function ingestWorkflowWorkbenchResults(args: {
  projectId: string;
  jobId: string;
  queryText: string;
  workflowSummaryJson: string;
  nodeOutputsJson: string;
}): Promise<OpenVikingSynthesisTrace> {
  const t0 = Date.now();
  const { projectId, jobId } = args;
  const trace: OpenVikingSynthesisTrace = {
    targetRoot: "",
    startedAt: new Date().toISOString()
  };
  let staging: string | undefined;
  try {
    workbenchIngestLog("info", "start", {
      jobId,
      projectId,
      openVikingUrl: openVikingBaseUrl()
    });

    const tHealth = Date.now();
    workbenchIngestLog("info", "health: checking", { jobId });
    const alive = await openVikingHealth();
    if (!alive) {
      trace.error = "health_check_failed";
      trace.finishedAt = new Date().toISOString();
      trace.durationMs = Date.now() - t0;
      workbenchIngestLog("warn", "health: failed (OpenViking unreachable or non-ok)", {
        jobId,
        ms: Date.now() - tHealth
      });
      return trace;
    }
    workbenchIngestLog("info", "health: ok", { jobId, ms: Date.now() - tHealth });

    if (!isOpenVikingApiKeyConfigured()) {
      trace.error = "missing_api_key";
      trace.finishedAt = new Date().toISOString();
      trace.durationMs = Date.now() - t0;
      workbenchIngestLog("warn", "skip: OPENVIKING_API_KEY not set (required for /api/v1/resources)", {
        jobId,
        projectId
      });
      return trace;
    }

    staging = await prepareStagingDir("workbench-results", projectId, jobId);
    trace.stagingDir = staging;

    const summaryJson = args.workflowSummaryJson.slice(0, OPENVIKING_WORKBENCH_SUMMARY_JSON_MAX);
    const nodeOutputsJson = args.nodeOutputsJson.slice(0, OPENVIKING_WORKBENCH_NODE_OUTPUTS_JSON_MAX);
    await writeUtf8File(path.join(staging, "00_workflow_summary.json"), summaryJson);
    await writeUtf8File(path.join(staging, "01_node_outputs.json"), nodeOutputsJson);

    workbenchIngestLog("info", "staged files written", {
      jobId,
      stagingDir: staging,
      summaryBytes: Buffer.byteLength(summaryJson, "utf8"),
      nodeOutputsBytes: Buffer.byteLength(nodeOutputsJson, "utf8"),
      queryPreviewChars: Math.min(args.queryText.length, 4000)
    });

    const base = synthesisTargetUri(projectId, jobId);
    const target = `${base}workbench-results/`;
    trace.ingestToUri = target;

    workbenchIngestLog("info", "POST /api/v1/resources wait:true (blocks until OpenViking finishes ingest; often slow: embeddings/VLM in ov.conf)", {
      jobId,
      ingestToUri: target,
      stagingDir: staging
    });
    const tResources = Date.now();
    try {
      trace.targetRoot = await addResourceDirectory(staging, target);
    } catch (resourceErr) {
      const errMsg =
        resourceErr instanceof Error ? resourceErr.message : String(resourceErr);
      workbenchIngestLog("warn", "POST /api/v1/resources failed", {
        jobId,
        target,
        ms: Date.now() - tResources,
        error: errMsg
      });
      logOpenVikingResourcesRenameHint(errMsg);
      throw resourceErr;
    }
    workbenchIngestLog("info", "POST /api/v1/resources completed", {
      jobId,
      ingestToUri: trace.ingestToUri,
      targetRoot: trace.targetRoot,
      canonicalDiffersFromIngestTo:
        trace.ingestToUri != null &&
        trace.targetRoot.replace(/\/$/, "") !== trace.ingestToUri.replace(/\/$/, ""),
      ms: Date.now() - tResources
    });

    await rmStagingQuiet(staging);
    staging = undefined;
    trace.stagingDir = undefined;

    workbenchIngestLog("info", "fetching L0 abstract, L1 overview, find (parallel)", {
      jobId,
      targetRoot: trace.targetRoot
    });
    const tFetch = Date.now();

    const abstractP = (async () => {
      const ta = Date.now();
      try {
        const r = await contentAbstract(trace.targetRoot);
        workbenchIngestLog("info", "content/abstract ok", { jobId, ms: Date.now() - ta });
        return r;
      } catch (e) {
        workbenchIngestLog("warn", "content/abstract failed", {
          jobId,
          ms: Date.now() - ta,
          error: e instanceof Error ? e.message : String(e)
        });
        return `abstract_error:${e instanceof Error ? e.message : String(e)}`;
      }
    })();

    const overviewP = (async () => {
      const to = Date.now();
      try {
        const r = await contentOverview(trace.targetRoot);
        workbenchIngestLog("info", "content/overview ok", { jobId, ms: Date.now() - to });
        return r;
      } catch (e) {
        workbenchIngestLog("warn", "content/overview failed", {
          jobId,
          ms: Date.now() - to,
          error: e instanceof Error ? e.message : String(e)
        });
        return `overview_error:${e instanceof Error ? e.message : String(e)}`;
      }
    })();

    const findP = (async () => {
      const tf = Date.now();
      try {
        const r = await openVikingFind(args.queryText.slice(0, 4000), trace.targetRoot);
        workbenchIngestLog("info", "search/find ok", { jobId, ms: Date.now() - tf });
        return r;
      } catch (e) {
        workbenchIngestLog("warn", "search/find failed", {
          jobId,
          ms: Date.now() - tf,
          error: e instanceof Error ? e.message : String(e)
        });
        return { error: e instanceof Error ? e.message : String(e) };
      }
    })();

    const [abs, ov, findRes] = await Promise.all([abstractP, overviewP, findP]);

    workbenchIngestLog("info", "L0/L1/find batch completed", { jobId, ms: Date.now() - tFetch });

    trace.abstract = abs;
    trace.overview = ov;
    trace.find = findRes;
    trace.finishedAt = new Date().toISOString();
    trace.durationMs = Date.now() - t0;
    workbenchIngestLog("info", "done", {
      jobId,
      targetRoot: trace.targetRoot,
      totalMs: trace.durationMs
    });
    return trace;
  } catch (e) {
    await rmStagingQuiet(staging);
    trace.stagingDir = undefined;
    trace.error = e instanceof Error ? e.message : String(e);
    trace.finishedAt = new Date().toISOString();
    trace.durationMs = Date.now() - t0;
    workbenchIngestLog("warn", "failed", {
      jobId,
      projectId,
      totalMs: trace.durationMs,
      error: trace.error,
      ...(e instanceof Error && e.stack ? { stack: e.stack } : {})
    });
    logOpenVikingResourcesRenameHint(trace.error ?? "");
    return trace;
  }
}

/** Compact OpenViking `find` payload for LLM context (worker jobs). */
export function formatFindForPrompt(findRes: unknown): string {
  if (findRes == null) return "(no find result)";
  if (typeof findRes === "object" && findRes !== null && "error" in findRes) {
    return JSON.stringify(findRes);
  }
  const hits = extractHits(findRes);
  if (hits.length === 0) {
    return JSON.stringify(findRes).slice(0, 4000);
  }
  return hits
    .slice(0, 8)
    .map((h, i) => `${i + 1}. ${JSON.stringify(h).slice(0, 500)}`)
    .join("\n");
}

function extractHits(findRes: any): any[] {
  if (!findRes || typeof findRes !== "object") return [];
  if (Array.isArray(findRes)) return findRes;
  for (const k of ["hits", "results", "items", "documents", "matches"]) {
    if (Array.isArray(findRes[k])) return findRes[k];
  }
  return [];
}

export async function ingestInterviewPack(args: {
  projectId: string;
  interviewId: string;
  transcriptExcerpt: string;
  summaryText: string;
  highlightQuotes: string[];
}): Promise<void> {
  if (!(await openVikingHealth())) return;
  if (!isOpenVikingApiKeyConfigured()) {
    console.warn(
      "[openviking] skip interview ingest: OPENVIKING_API_KEY is empty (required when the server uses API key auth)"
    );
    return;
  }
  const staging = await prepareStagingDir("interview", args.projectId, args.interviewId);
  try {
    await writeUtf8File(
      path.join(staging, "transcript_excerpt.txt"),
      args.transcriptExcerpt.slice(0, 120_000)
    );
    await writeUtf8File(path.join(staging, "summary.txt"), (args.summaryText || "").slice(0, 32_000));
    await writeUtf8File(
      path.join(staging, "highlights.txt"),
      args.highlightQuotes.map((q, i) => `[${i + 1}] ${q}`).join("\n\n").slice(0, 120_000)
    );
    const target = interviewTargetUri(args.projectId, args.interviewId);
    await addResourceDirectory(staging, target);
  } finally {
    await rmStagingQuiet(staging);
  }
}
