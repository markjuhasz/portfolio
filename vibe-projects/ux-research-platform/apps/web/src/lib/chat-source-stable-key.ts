import { parseEvidenceGraphUri } from "@web/lib/evidence-chain-chat";

/** Canonical key for deduping / matching chat sources to grounding refs (mirrors chat route). */
export function chatSourceStableKey(uri: string, fetchUri?: string): string {
  const p = parseEvidenceGraphUri(uri);
  if (p) return `${p.kind}:${p.id}`;
  const grounding = uri.match(/^grounding:\/\/([^/]+)\/(.+)$/);
  if (grounding?.[1] && grounding[2]) {
    return `${grounding[1]}:${grounding[2]}`;
  }
  if (uri.startsWith("chunk:")) return uri;
  const ev = uri.match(/^evidence:\/\/([^/]+)\/(.+)$/);
  if (ev?.[1] && ev[2]) {
    return `${ev[1]}:${ev[2]}`;
  }
  if (fetchUri) {
    try {
      const q = fetchUri.includes("?") ? fetchUri.split("?")[1] ?? "" : "";
      const params = new URLSearchParams(q);
      const c = params.get("chunkId");
      if (c) return `chunk:${c}`;
      const ragChunk = params.get("ragChunkId");
      if (ragChunk) return `ragChunk:${ragChunk}`;
      const o = params.get("observationId");
      if (o) return `observation:${o}`;
      const r = params.get("recommendationId");
      if (r) return `recommendation:${r}`;
    } catch {
      /* ignore */
    }
  }
  return uri;
}
