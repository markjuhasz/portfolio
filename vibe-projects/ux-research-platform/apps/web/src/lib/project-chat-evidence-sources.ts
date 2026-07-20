import { parseEvidenceGraphUri } from "@web/lib/evidence-chain-chat";

const GROUNDING_SURFACED_TYPES = new Set([
  "chunk",
  "observation",
  "recommendation",
  "code",
  "report"
]);

export type ChatSourceRowLike = {
  uri: string;
  fetchUri?: string;
};

/**
 * True when a chat source row is backed by resolvable project evidence (not raw artifact blobs).
 * Used to filter the merged sources list for research-grounded replies.
 */
export function isEvidenceSurfacedChatSourceRow(source: ChatSourceRowLike): boolean {
  const uri = source.uri?.trim() ?? "";
  if (!uri) return false;
  if (uri.startsWith("artifact://")) return false;
  if (parseEvidenceGraphUri(uri)) return true;

  const grounding = uri.match(/^grounding:\/\/([^/]+)\/(.+)$/);
  if (grounding?.[1] && GROUNDING_SURFACED_TYPES.has(grounding[1])) return true;
  if (uri.startsWith("chunk:")) return true;

  if (uri.startsWith("evidence://")) {
    return Boolean(
      source.fetchUri?.includes("/research-embedding-source") ||
        source.fetchUri?.includes("research-embedding-source")
    );
  }

  if (source.fetchUri) {
    try {
      const q = source.fetchUri.includes("?")
        ? (source.fetchUri.split("?")[1] ?? "")
        : "";
      const params = new URLSearchParams(q);
      if (params.get("chunkId")) return true;
      if (params.get("observationId")) return true;
      if (params.get("recommendationId")) return true;
      if (source.fetchUri.includes("/openviking-resource")) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}
