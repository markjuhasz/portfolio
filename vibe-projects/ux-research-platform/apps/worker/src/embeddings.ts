import type { PrismaClient } from "@prisma/client";
import {
  embedTextsForRag,
  isRagEmbeddingConfigured
} from "@ux-platform/ai";
import {
  hashEmbedText,
  upsertResearchEmbedding,
  deleteEmbeddingsByTranscriptId,
  RESEARCH_EMBEDDING_DIMENSION
} from "./rag-pg.js";

/**
 * Chunk size for local OpenAI-compatible embedders (e.g. Ollama `nomic-embed-text`).
 * That model is advertised with a large context, but many stacks still enforce ~2048
 * tokens; long transcript segments must be split like transcript windows.
 */
const RAG_EMBED_CHUNK_CHARS = 1500;
const RAG_EMBED_CHUNK_STEP = 1200;

/** Overlapping windows over `text` (same shape as legacy transcript_window embedding). */
function* iterRagEmbedWindows(text: string): Generator<string> {
  const full = text.trim();
  if (!full) return;
  if (full.length <= RAG_EMBED_CHUNK_CHARS) {
    yield full;
    return;
  }
  for (let start = 0; start < full.length; start += RAG_EMBED_CHUNK_STEP) {
    const slice = full.slice(start, start + RAG_EMBED_CHUNK_CHARS).trim();
    if (!slice) break;
    yield slice;
    if (start + RAG_EMBED_CHUNK_CHARS >= full.length) break;
  }
}

export function normalizeEmbeddingForStorage(vec: number[]): number[] {
  if (vec.length === RESEARCH_EMBEDDING_DIMENSION) return vec;
  if (vec.length > RESEARCH_EMBEDDING_DIMENSION) {
    console.warn(
      `[embeddings] truncating embedding length ${vec.length} -> ${RESEARCH_EMBEDDING_DIMENSION}`
    );
    return vec.slice(0, RESEARCH_EMBEDDING_DIMENSION);
  }
  const out = [...vec];
  while (out.length < RESEARCH_EMBEDDING_DIMENSION) out.push(0);
  return out;
}

export async function embedHighlightForRag(
  prisma: PrismaClient,
  _apiKeyUnused: string,
  highlightId: string
): Promise<void> {
  const h = await prisma.highlight.findUnique({
    where: { id: highlightId },
    select: { id: true, projectId: true, quoteText: true, interviewId: true }
  });
  if (!h?.quoteText?.trim()) return;
  const text = h.quoteText.trim().slice(0, RAG_EMBED_CHUNK_CHARS);
  const hash = hashEmbedText(text);
  const [vec] = await embedTextsForRag([text]);
  if (!vec?.length) return;
  await upsertResearchEmbedding(prisma, {
    projectId: h.projectId,
    sourceType: "highlight",
    sourceId: h.id,
    textHash: hash,
    content: text.slice(0, 8000),
    interviewId: h.interviewId,
    transcriptId: null,
    embedding: normalizeEmbeddingForStorage(vec)
  });
}

export async function embedInterviewForRag(
  prisma: PrismaClient,
  apiKey: string,
  interviewId: string
): Promise<void> {
  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    include: {
      transcripts: {
        include: { segments: true }
      }
    }
  });
  const transcript = interview?.transcripts[0];
  if (!interview || !transcript) return;

  const projectId = interview.projectId;
  const segments = [...(transcript.segments ?? [])].sort(
    (a, b) => a.sequenceIndex - b.sequenceIndex
  );

  if (segments.length > 0) {
    await deleteEmbeddingsByTranscriptId(prisma, transcript.id);
    for (const seg of segments) {
      const raw = (seg.redactedText || seg.rawText || "").trim();
      if (!raw) continue;
      let chunkIndex = 0;
      for (const slice of iterRagEmbedWindows(raw)) {
        const hash = hashEmbedText(slice);
        const [vec] = await embedTextsForRag([slice]);
        if (!vec?.length) continue;
        await upsertResearchEmbedding(prisma, {
          projectId,
          sourceType: "transcript_segment",
          sourceId: `${seg.id}:c:${chunkIndex}`,
          textHash: hash,
          content: slice.slice(0, 8000),
          interviewId,
          transcriptId: transcript.id,
          embedding: normalizeEmbeddingForStorage(vec)
        });
        chunkIndex += 1;
      }
    }
    return;
  }

  const full = (transcript.redactedText || transcript.rawText || "").trim();
  if (!full) return;

  await deleteEmbeddingsByTranscriptId(prisma, transcript.id);

  let winIndex = 0;
  for (const slice of iterRagEmbedWindows(full)) {
    const sourceId = `${transcript.id}:win:${winIndex}`;
    const hash = hashEmbedText(slice);
    const [vec] = await embedTextsForRag([slice]);
    if (!vec?.length) continue;
    await upsertResearchEmbedding(prisma, {
      projectId,
      sourceType: "transcript_window",
      sourceId,
      textHash: hash,
      content: slice.slice(0, 8000),
      interviewId,
      transcriptId: transcript.id,
      embedding: normalizeEmbeddingForStorage(vec)
    });
    winIndex += 1;
  }
}

export async function processEmbeddingJob(
  prisma: PrismaClient,
  apiKey: string,
  data: { kind: "highlight"; highlightId: string } | { kind: "interview"; interviewId: string }
): Promise<void> {
  if (!isRagEmbeddingConfigured()) return;
  if (data.kind === "highlight") {
    await embedHighlightForRag(prisma, apiKey, data.highlightId);
  } else {
    await embedInterviewForRag(prisma, apiKey, data.interviewId);
  }
}
