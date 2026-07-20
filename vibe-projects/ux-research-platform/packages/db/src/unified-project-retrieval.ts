import type { PrismaClient } from "@prisma/client";
import { searchSimilarEmbeddings, type SimilarEmbeddingRow } from "./rag";
import {
  searchSimilarArtifactChunks,
  searchArtifactChunksFullText,
  type ArtifactChunkRow
} from "./artifact-retrieval";

export type UnifiedRetrievalRow =
  | (SimilarEmbeddingRow & { layer: "evidence" })
  | ArtifactChunkRow;

function rrfScore(rank: number, k = 60): number {
  return 1 / (k + rank);
}

/**
 * Merge vector hits from evidence + artifacts with optional English FTS on artifacts.
 * Evidence rows de-dupe by (sourceType, sourceId). Artifact rows use one row per
 * `ArtifactRetrievalChunk` (unique id); optionally capped per logical source via
 * `maxArtifactChunksPerSource`.
 */
export async function searchUnifiedProjectRetrieval(
  prisma: PrismaClient,
  args: {
    projectId: string;
    queryVector: number[];
    queryText: string;
    limit: number;
    /** Max rows to pull from each channel before RRF (default sized for chat). */
    perChannel?: number;
    /** Max artifact chunks per (sourceKind, sourceId) after RRF ranking (default 3). */
    maxArtifactChunksPerSource?: number;
  }
): Promise<UnifiedRetrievalRow[]> {
  const per = Math.max(
    4,
    Math.min(24, args.perChannel ?? Math.ceil(args.limit * 1.5))
  );
  const q = args.queryText.trim();

  const [evidenceVec, artiVec, artiTxt] = await Promise.all([
    searchSimilarEmbeddings(prisma, {
      projectId: args.projectId,
      queryVector: args.queryVector,
      limit: per
    }),
    searchSimilarArtifactChunks(prisma, {
      projectId: args.projectId,
      queryVector: args.queryVector,
      limit: per
    }),
    q.length > 1
      ? searchArtifactChunksFullText(prisma, {
          projectId: args.projectId,
          queryText: q,
          limit: Math.min(12, per)
        })
      : Promise.resolve([])
  ]);

  const scores = new Map<string, number>();
  const byKey = new Map<string, UnifiedRetrievalRow>();

  const addList = (rows: UnifiedRetrievalRow[], offset: number) => {
    rows.forEach((row, i) => {
      const key =
        row.layer === "evidence"
          ? `e:${row.sourceType}:${row.sourceId}`
          : `a:${row.id}`;
      const s = rrfScore(i + offset);
      scores.set(key, (scores.get(key) ?? 0) + s);
      if (!byKey.has(key)) byKey.set(key, row);
    });
  };

  addList(
    evidenceVec.map(r => ({ ...r, layer: "evidence" as const })),
    0
  );
  addList(artiVec, 0);
  addList(artiTxt, 2);

  const sortedKeys = [...scores.entries()].sort((a, b) => b[1] - a[1]);

  const maxPerArtifactSource = Math.max(
    1,
    Math.min(12, args.maxArtifactChunksPerSource ?? 3)
  );
  const perArtifactSource = new Map<string, number>();
  const result: UnifiedRetrievalRow[] = [];

  for (const [k] of sortedKeys) {
    if (result.length >= args.limit) break;
    const row = byKey.get(k);
    if (!row) continue;
    if (row.layer === "artifact") {
      const sk = `${row.sourceType}:${row.sourceId}`;
      const n = perArtifactSource.get(sk) ?? 0;
      if (n >= maxPerArtifactSource) continue;
      perArtifactSource.set(sk, n + 1);
    }
    result.push(row);
  }

  return result;
}

export function formatUnifiedRetrievalForPrompt(
  rows: UnifiedRetrievalRow[],
  opts?: { maxTotalChars?: number; maxCharsPerRow?: number }
): string {
  const maxTotal = opts?.maxTotalChars ?? 12_000;
  const perRow = opts?.maxCharsPerRow ?? 2000;
  const lines: string[] = [];
  let used = 0;
  for (const r of rows) {
    if (used >= maxTotal) break;
    const head =
      r.layer === "evidence"
        ? `[evidence:${r.sourceType}:${r.sourceId}]`
        : `[artifact:${r.sourceType}:${r.sourceId} chunk#${r.chunkIndex + 1}${
            r.title ? ` "${r.title.slice(0, 80)}"` : ""
          }]`;
    const body = r.content.replace(/\s+/g, " ").trim().slice(0, perRow);
    const line = `${head}\n${body}`;
    if (used + line.length > maxTotal) break;
    lines.push(line);
    used += line.length + 2;
  }
  return lines.join("\n\n");
}

/** Evidence-only rows for explicit verbatim grounding (prepend to unified prompt). */
export function formatEvidenceRowsForPrompt(
  rows: SimilarEmbeddingRow[],
  opts?: { maxTotalChars?: number; maxCharsPerRow?: number }
): string {
  const maxTotal = opts?.maxTotalChars ?? 8000;
  const perRow = opts?.maxCharsPerRow ?? 2500;
  const lines: string[] = [];
  let used = 0;
  for (const r of rows) {
    if (used >= maxTotal) break;
    const head = `[evidence:${r.sourceType}:${r.sourceId}]`;
    const body = r.content.replace(/\s+/g, " ").trim().slice(0, perRow);
    const line = `${head}\n${body}`;
    if (used + line.length > maxTotal) break;
    lines.push(line);
    used += line.length + 2;
  }
  return lines.join("\n\n");
}
