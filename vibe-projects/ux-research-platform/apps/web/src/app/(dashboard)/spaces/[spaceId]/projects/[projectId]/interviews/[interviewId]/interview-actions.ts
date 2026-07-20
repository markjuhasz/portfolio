"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@web/lib/prisma";
import { deleteEmbeddingsByHighlightId } from "@db/rag";
import { parseTranscriptForImport } from "@web/lib/transcript-import-pipeline";
import { removeTranscriptsForInterview } from "@web/lib/transcript-replace";
import {
  reconstructRedactedText,
  uniqueSpeakerLabels,
  type ParsedTranscriptSegment
} from "@web/lib/transcript-parse";
import { getChatCompletionEnv } from "@ai/chat-completion-env";
import { inferSpeakerRoleMap } from "@web/lib/transcript-speaker-infer";

export async function renameInterview(formData: FormData) {
  const interviewId = formData.get("interviewId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const title = (formData.get("title") as string)?.trim() || null;
  if (!interviewId || !spaceId || !projectId) return;

  await prisma.interview.update({
    where: { id: interviewId },
    data: { title }
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`);
}

/** First import or full replace: removes any existing transcript(s) for the interview, then saves parsed text + segments. */
export async function importTranscript(formData: FormData) {
  const interviewId = formData.get("interviewId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const rawText = formData.get("rawText") as string;
  if (!interviewId || !spaceId || !projectId || !rawText?.trim()) return;

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId }
  });
  if (!interview) return;

  const trimmed = rawText.trim();
  const wordTimestampTranscript = formData.get("wordTimestampTranscript") === "on";

  const interviewPath = `/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`;

  await removeTranscriptsForInterview(interviewId);

  const { segments, redactedText } = parseTranscriptForImport(trimmed, {
    wordTimestampTranscript
  });

  await prisma.transcript.create({
    data: {
      interviewId,
      rawText: trimmed,
      redactedText,
      segments: {
        create: segments.map((s, sequenceIndex) => ({
          sequenceIndex,
          speakerLabel: s.speakerLabel,
          startMs: s.startMs,
          rawText: s.body,
          redactedText: s.body
        }))
      }
    }
  });

  revalidatePath(interviewPath);
}

/** Optional post-import: map speaker tokens to clearer roles via LM (preserves segment ids). */
export async function applyTranscriptSpeakerLlmAugment(formData: FormData) {
  const interviewId = formData.get("interviewId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  if (!interviewId || !spaceId || !projectId) return;

  if (!getChatCompletionEnv()) return;

  const interviewPath = `/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`;

  const transcript = await prisma.transcript.findFirst({
    where: { interviewId },
    orderBy: { createdAt: "desc" },
    include: { segments: true }
  });
  if (!transcript || transcript.segments.length === 0) return;

  const sorted = [...transcript.segments].sort((a, b) => a.sequenceIndex - b.sequenceIndex);
  const parsed: ParsedTranscriptSegment[] = sorted.map((s) => ({
    speakerLabel: s.speakerLabel,
    body: s.redactedText,
    startMs: s.startMs
  }));

  const labels = uniqueSpeakerLabels(parsed);
  if (labels.length < 2) return;

  const excerpt = (transcript.rawText || transcript.redactedText || "").trim();
  const map = await inferSpeakerRoleMap({
    transcriptExcerpt: excerpt,
    shorthandLabels: labels,
    participantCountHint: labels.length
  });
  if (!map || Object.keys(map).length === 0) {
    revalidatePath(interviewPath);
    return;
  }

  const merged: ParsedTranscriptSegment[] = parsed.map((seg) => {
    if (!seg.speakerLabel) return seg;
    const next = map[seg.speakerLabel];
    return next ? { ...seg, speakerLabel: next } : seg;
  });
  const redactedText = reconstructRedactedText(merged);

  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < sorted.length; i++) {
      const row = sorted[i]!;
      const newLabel = merged[i]!.speakerLabel;
      if (newLabel !== row.speakerLabel) {
        await tx.transcriptSegment.update({
          where: { id: row.id },
          data: { speakerLabel: newLabel }
        });
      }
    }
    await tx.transcript.update({
      where: { id: transcript.id },
      data: { redactedText }
    });
  });

  revalidatePath(interviewPath);
}

/**
 * Rename a speaker label: one segment (`thisTurn` + `segmentId`) or every matching label (`all`).
 * Form: `renameScope` = `thisTurn` | `all` (omit field for legacy `all`).
 */
export async function renameTranscriptSpeaker(formData: FormData) {
  const interviewId = formData.get("interviewId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const oldSpeakerRaw = (formData.get("oldSpeakerLabel") as string) ?? "";
  const newLabel = (formData.get("newSpeakerLabel") as string)?.trim() ?? "";
  /** UI always sends this; default `all` matches pre-checkbox behavior if the field is omitted. */
  const renameScopeRaw = (formData.get("renameScope") as string) ?? "all";
  const segmentId = (formData.get("segmentId") as string) ?? "";

  if (!interviewId || !spaceId || !projectId || !newLabel || newLabel.length > 120) return;

  const oldLabel = oldSpeakerRaw === "" ? null : oldSpeakerRaw;
  const thisTurnOnly = renameScopeRaw === "thisTurn";

  const transcript = await prisma.transcript.findFirst({
    where: { interviewId },
    orderBy: { createdAt: "desc" },
    select: { id: true }
  });
  if (!transcript) return;

  if (thisTurnOnly) {
    if (!segmentId) return;
    const seg = await prisma.transcriptSegment.findFirst({
      where: { id: segmentId, transcriptId: transcript.id }
    });
    if (!seg) return;
    const matchesOld =
      oldLabel === null ? seg.speakerLabel === null : seg.speakerLabel === oldLabel;
    if (!matchesOld) return;
    await prisma.transcriptSegment.update({
      where: { id: segmentId },
      data: { speakerLabel: newLabel }
    });
  } else {
    await prisma.transcriptSegment.updateMany({
      where:
        oldLabel === null
          ? { transcriptId: transcript.id, speakerLabel: null }
          : { transcriptId: transcript.id, speakerLabel: oldLabel },
      data: { speakerLabel: newLabel }
    });
  }

  const segs = await prisma.transcriptSegment.findMany({
    where: { transcriptId: transcript.id },
    orderBy: { sequenceIndex: "asc" }
  });

  const redactedText = reconstructRedactedText(
    segs.map((s) => ({
      speakerLabel: s.speakerLabel,
      body: s.redactedText,
      startMs: s.startMs
    }))
  );

  await prisma.transcript.update({
    where: { id: transcript.id },
    data: { redactedText }
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`);
}

function parseHighlightIndexField(v: FormDataEntryValue | null): number | null {
  if (v == null || v === "") return null;
  const s = typeof v === "string" ? v : String(v);
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
}

export async function addHighlight(formData: FormData) {
  const interviewId = formData.get("interviewId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const quoteText = (formData.get("quoteText") as string)?.trim();
  if (!interviewId || !spaceId || !projectId || !quoteText) return;

  let startCharIndex = parseHighlightIndexField(formData.get("startCharIndex"));
  let endCharIndex = parseHighlightIndexField(formData.get("endCharIndex"));

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: {
      id: true,
      projectId: true,
      transcripts: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { redactedText: true }
      }
    }
  });
  if (!interview) return;

  const canonical = interview.transcripts[0]?.redactedText ?? "";
  if (
    startCharIndex != null &&
    endCharIndex != null &&
    canonical.length > 0 &&
    startCharIndex >= 0 &&
    endCharIndex <= canonical.length &&
    startCharIndex < endCharIndex
  ) {
    const slice = canonical.slice(startCharIndex, endCharIndex);
    if (slice !== quoteText) {
      startCharIndex = null;
      endCharIndex = null;
    }
  } else {
    startCharIndex = null;
    endCharIndex = null;
  }

  await prisma.highlight.create({
    data: {
      projectId: interview.projectId,
      interviewId,
      quoteText,
      normalizedText: quoteText,
      startCharIndex: startCharIndex ?? undefined,
      endCharIndex: endCharIndex ?? undefined
    }
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`);
}

export async function updateInterviewSummary(formData: FormData) {
  const interviewId = formData.get("interviewId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const summaryText = (formData.get("summaryText") as string)?.trim() ?? "";
  if (!interviewId || !spaceId || !projectId) return;

  await prisma.interview.update({
    where: { id: interviewId },
    data: { summaryText: summaryText || null }
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`);
}

export async function deleteAnalysisChunk(formData: FormData) {
  const chunkId = formData.get("chunkId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const interviewId = formData.get("interviewId") as string;
  if (!chunkId || !spaceId || !projectId || !interviewId) return;

  const chunk = await prisma.analysisChunk.findFirst({
    where: { id: chunkId, interviewId, projectId }
  });
  if (!chunk) return;

  await prisma.analysisChunk.delete({
    where: { id: chunkId }
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`);
}

export async function deleteHighlight(formData: FormData) {
  const highlightId = formData.get("highlightId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const interviewId = formData.get("interviewId") as string;
  if (!highlightId || !spaceId || !projectId || !interviewId) return;

  const highlight = await prisma.highlight.findFirst({
    where: {
      id: highlightId,
      interviewId
    }
  });
  if (!highlight) return;

  await deleteEmbeddingsByHighlightId(prisma, highlightId);

  await prisma.highlight.delete({
    where: { id: highlightId }
  });

  revalidatePath(`/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`);
}
