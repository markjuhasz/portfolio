import {
  contentOverview,
  evidenceGraphTargetUri,
  formatFindForPrompt,
  isOpenVikingEnabled,
  openVikingFind,
  openVikingHealth
} from "./openviking-client.js";
import { isOpenVikingSupplementalEnabled } from "@ux-platform/ai";
import { projectMemoryTargetUri } from "./openviking-memory-impl.js";

function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max)}…`;
}

function readmeOvMaxChars(): number {
  const raw = process.env.README_OPENVIKING_CONTEXT_MAX_CHARS ?? "4000";
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 200) return 4000;
  return Math.min(n, 32_000);
}

function perOverviewCap(total: number): number {
  return Math.max(400, Math.floor(total / 3));
}

/**
 * Bounded OpenViking retrieval for README refresh: memory digest overview + evidence-graph
 * overview, plus narrow scoped find queries. Returns empty string when disabled or on failure.
 */
export async function gatherReadmeOpenVikingContext(projectId: string): Promise<string> {
  if (!isOpenVikingEnabled() || !isOpenVikingSupplementalEnabled()) {
    console.info(
      "[readme-openviking] skip (OpenViking disabled or OPENVIKING_SUPPLEMENTAL not enabled)"
    );
    return "";
  }
  if (!(await openVikingHealth())) {
    console.info("[readme-openviking] skip (OpenViking health check failed)");
    return "";
  }

  const maxTotal = readmeOvMaxChars();
  const ovCap = perOverviewCap(maxTotal);
  const findCap = Math.max(400, Math.floor(maxTotal / 3));

  const memoryUri = projectMemoryTargetUri(projectId);
  const evidenceUri = evidenceGraphTargetUri(projectId);

  try {
    const [memOverview, evOverview, findMem, findEv] = await Promise.all([
      contentOverview(memoryUri).catch(
        (e: unknown) => `overview_error:${e instanceof Error ? e.message : String(e)}`
      ),
      contentOverview(evidenceUri).catch(
        (e: unknown) => `overview_error:${e instanceof Error ? e.message : String(e)}`
      ),
      openVikingFind(
        "current research status themes priorities recommendations",
        memoryUri
      ).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })),
      openVikingFind(
        "coded evidence chunks observations recommendations",
        evidenceUri
      ).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }))
    ]);

    const memOvStr = typeof memOverview === "string" ? memOverview : JSON.stringify(memOverview);
    const evOvStr = typeof evOverview === "string" ? evOverview : JSON.stringify(evOverview);

    const parts = [
      "--- OpenViking memory/ subtree (project capsule) ---",
      clip(memOvStr, ovCap),
      "",
      "--- OpenViking evidence-graph/ subtree ---",
      clip(evOvStr, ovCap),
      "",
      "--- Semantic find (scoped to memory/) ---",
      clip(formatFindForPrompt(findMem), findCap),
      "",
      "--- Semantic find (scoped to evidence-graph/) ---",
      clip(formatFindForPrompt(findEv), findCap)
    ];

    let block = parts.join("\n");
    if (block.length > maxTotal) {
      block = `${block.slice(0, maxTotal)}\n…(truncated to README_OPENVIKING_CONTEXT_MAX_CHARS)`;
    }

    console.info(
      "[readme-openviking] included context",
      projectId,
      `chars=${block.length}`,
      `cap=${maxTotal}`
    );
    return block;
  } catch (e) {
    console.warn("[readme-openviking] gather failed:", e);
    return "";
  }
}
