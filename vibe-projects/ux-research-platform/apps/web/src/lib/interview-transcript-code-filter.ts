import { segmentBodyRangesInFull } from "@web/lib/transcript-parse";

/** Chunk rows from Prisma (or API) used to map codes onto transcript segments. */
export type ChunkCodingRow = {
  transcriptSegmentId: string | null;
  startCharIndex: number | null;
  endCharIndex: number | null;
  assignments: { code: { id: string; label: string } }[];
};

/**
 * Lists unique codes assigned to chunks for this interview and maps each segment id
 * to code ids for chunks anchored on that segment (by id or by overlapping char range in full transcript).
 */
export function buildTranscriptCodeFilterIndex(
  segments: { id: string; speakerLabel: string | null; redactedText: string }[],
  fullTranscript: string,
  chunks: ChunkCodingRow[]
): {
  codes: { id: string; label: string }[];
  codeIdsBySegmentId: Record<string, string[]>;
} {
  const codeMeta = new Map<string, string>();
  for (const ch of chunks) {
    for (const a of ch.assignments) {
      codeMeta.set(a.code.id, a.code.label);
    }
  }

  const codeIdsBySegmentIdMap = new Map<string, Set<string>>();
  for (const seg of segments) {
    codeIdsBySegmentIdMap.set(seg.id, new Set());
  }

  const bodyRanges = segmentBodyRangesInFull(segments, fullTranscript);
  const rangesOk = bodyRanges.length === segments.length && segments.length > 0;

  for (const ch of chunks) {
    if (ch.assignments.length === 0) continue;
    const codeIds = ch.assignments.map((a) => a.code.id);
    const targets = new Set<string>();

    if (ch.transcriptSegmentId && codeIdsBySegmentIdMap.has(ch.transcriptSegmentId)) {
      targets.add(ch.transcriptSegmentId);
    }

    if (
      targets.size === 0 &&
      rangesOk &&
      ch.startCharIndex != null &&
      ch.endCharIndex != null &&
      ch.endCharIndex > ch.startCharIndex
    ) {
      const cs = ch.startCharIndex;
      const ce = ch.endCharIndex;
      for (let i = 0; i < segments.length; i++) {
        const br = bodyRanges[i]!;
        if (ce > br.start && cs < br.end) {
          targets.add(segments[i]!.id);
        }
      }
    }

    for (const sid of targets) {
      const set = codeIdsBySegmentIdMap.get(sid);
      if (!set) continue;
      for (const cid of codeIds) {
        set.add(cid);
      }
    }
  }

  const codes = [...codeMeta.entries()]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));

  const codeIdsBySegmentId: Record<string, string[]> = {};
  for (const [sid, set] of codeIdsBySegmentIdMap) {
    codeIdsBySegmentId[sid] = [...set];
  }

  return { codes, codeIdsBySegmentId };
}

export type TranscriptCodingFilterPayload = ReturnType<typeof buildTranscriptCodeFilterIndex>;
