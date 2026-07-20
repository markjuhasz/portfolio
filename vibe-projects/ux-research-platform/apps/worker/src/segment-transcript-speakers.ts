import type { PrismaClient } from "@prisma/client";
import type { ParsedTranscriptSegment } from "@ux-platform/transcript-parse";
import {
  parseTranscriptWithSpeakers,
  uniqueSpeakerLabels
} from "@ux-platform/transcript-parse";
import {
  budgetForTask,
  completeStructuredJson,
  completeStructuredJsonWithCascade,
  getChatCompletionEnv,
  speakerTurnsJsonSchema,
  speakerTurnsOutputSchema,
  workerLlmTimeoutMs,
  type SpeakerTurnsOutput,
  type StructuredJsonResult
} from "@ux-platform/ai";
import { openAiCascadeForWorkflowModel } from "./llm-completion.js";
import { runWithLlmTimeout } from "./util.js";

function normalizeNewlines(s: string): string {
  return s.replace(/\r\n/g, "\n");
}

function reconstructCanonical(turns: { speaker: string; text: string }[]): string {
  return turns.map((t) => `${t.speaker}: ${t.text}`).join("\n");
}

type Turn = { speaker: string; text: string };

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const cleaned = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

function parseTurnsFromResponse(raw: string): Turn[] | null {
  const parsed = extractJsonObject(raw);
  if (!parsed || typeof parsed !== "object") return null;
  const turnsRaw = (parsed as { turns?: unknown; segments?: unknown }).turns ??
    (parsed as { segments?: unknown }).segments;
  if (!Array.isArray(turnsRaw)) return null;
  const out: Turn[] = [];
  for (const row of turnsRaw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const speaker =
      typeof r.speaker === "string"
        ? r.speaker.trim()
        : typeof r.speakerLabel === "string"
          ? r.speakerLabel.trim()
          : "";
    const text =
      typeof r.text === "string"
        ? r.text
        : typeof r.utterance === "string"
          ? r.utterance
          : typeof r.body === "string"
            ? r.body
            : "";
    if (!speaker || !text) continue;
    out.push({ speaker, text: text });
  }
  return out.length > 0 ? out : null;
}

/** Map free-form speaker names to exactly N stable labels (order of first appearance). */
function enforceSpeakerCardinality(turns: Turn[], n: number): Turn[] {
  const order: string[] = [];
  for (const t of turns) {
    if (!order.includes(t.speaker)) order.push(t.speaker);
  }
  const labels: string[] = [];
  for (let i = 0; i < n; i++) {
    labels.push(order[i] ?? `Speaker ${i + 1}`);
  }
  const map = new Map<string, string>();
  order.forEach((name, i) => {
    map.set(name, labels[Math.min(i, n - 1)]!);
  });
  return turns.map((t) => ({
    speaker: map.get(t.speaker) ?? labels[0]!,
    text: t.text
  }));
}

function validateTurnsCoverTranscript(turns: Turn[], full: string): boolean {
  const joined = normalizeNewlines(turns.map((t) => t.text).join(""));
  const src = normalizeNewlines(full).trim();
  return joined.trim() === src;
}

async function persistParsedSegments(
  prisma: PrismaClient,
  transcriptId: string,
  segments: ParsedTranscriptSegment[],
  redactedText: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.transcriptSegment.deleteMany({
      where: { transcriptId }
    });
    await tx.transcriptSegment.createMany({
      data: segments.map((s, sequenceIndex) => ({
        transcriptId,
        sequenceIndex,
        speakerLabel: s.speakerLabel,
        startMs: s.startMs,
        rawText: s.body,
        redactedText: s.body
      }))
    });
    await tx.transcript.update({
      where: { id: transcriptId },
      data: { redactedText }
    });
  });
}

/**
 * Splits the transcript into `speakerCount` speakers (rule-based parse first; LLM fallback).
 * Returns whether segments were written successfully.
 */
export async function runSpeakerSegmentationJob(
  prisma: PrismaClient,
  openaiClient: unknown | null,
  llmModel: string,
  interviewId: string,
  speakerCount: number
): Promise<boolean> {
  const n = Math.min(12, Math.max(2, Math.floor(speakerCount)));

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    select: { id: true }
  });
  if (!interview) {
    console.warn("[segment-speakers] interview not found", interviewId);
    return false;
  }

  const transcript = await prisma.transcript.findFirst({
    where: { interviewId },
    orderBy: { createdAt: "desc" },
    include: { segments: true }
  });

  if (!transcript) {
    console.warn("[segment-speakers] no transcript", interviewId);
    return false;
  }

  const source = normalizeNewlines(
    (transcript.rawText || transcript.redactedText || "").trim()
  );
  if (!source) {
    console.warn("[segment-speakers] empty transcript", interviewId);
    return false;
  }

  const parsed = parseTranscriptWithSpeakers(source);
  const labels = uniqueSpeakerLabels(parsed.segments);
  if (labels.length === n && n >= 2) {
    await persistParsedSegments(prisma, transcript.id, parsed.segments, parsed.redactedText);
    console.log(
      "[segment-speakers] rule-based parse matched speaker count; skipped LLM",
      interviewId,
      "speakers=",
      labels.join(", ")
    );
    return true;
  }

  const cascade = openAiCascadeForWorkflowModel(llmModel);
  if (!openaiClient && cascade.length === 0) {
    console.warn(
      "[segment-speakers] skip (no LLM — configure LM_SERVER_BASE_URL and/or GROQ_API_KEY for cascade)",
      interviewId
    );
    return false;
  }

  const system = `You are a UX research assistant. Split the transcript into conversational turns for EXACTLY ${n} distinct speakers.
Return ONLY valid JSON with this shape:
{ "turns": [ { "speaker": "<short unique role name>", "text": "<verbatim words for that turn>" }, ... ] }

Rules:
- Use EXACTLY ${n} different "speaker" strings across the whole file (e.g. Interviewer, Participant, Observer).
- Preserve wording: each "text" must be copied verbatim from the transcript (no paraphrase). 
- "text" fields concatenated in order must equal the full transcript (same characters as given; line breaks may be \\n only).
- One speaker may have multiple consecutive turns.
- Do not add commentary outside JSON.`;

  const b = budgetForTask("speaker_segmentation");
  const userCap = b.maxInputChars ?? 28_000;
  if (source.length > userCap) {
    console.warn(
      `[segment-speakers] transcript ${source.length} chars exceeds cap ${userCap}; only the prefix is sent to the LLM`
    );
  }
  const user = `Transcript:\n"""${source.slice(0, userCap)}"""`;

  let raw = "";
  try {
    const res = (await runWithLlmTimeout(
      workerLlmTimeoutMs(),
      `[segment-speakers] ${interviewId}`,
      signal =>
        cascade.length > 0
          ? completeStructuredJsonWithCascade(cascade, {
              model: llmModel,
              system,
              user,
              maxTokens: b.maxTokens,
              temperature: b.temperature,
              signal,
              jobType: "speaker_segmentation",
              step: "segment_turns",
              schema: speakerTurnsOutputSchema,
              jsonSchema: speakerTurnsJsonSchema,
              schemaName: "SpeakerTurnsOutput",
              taskLabel: "speaker_segmentation"
            })
          : (() => {
              const env = getChatCompletionEnv();
              if (!env?.baseUrl) {
                return Promise.resolve({
                  ok: false as const,
                  raw: "",
                  error: "no_lm_target",
                  path: "none"
                });
              }
              return completeStructuredJson(openaiClient!, {
                baseUrl: env.baseUrl,
                apiKey: env.apiKey,
                model: llmModel,
                system,
                user,
                maxTokens: b.maxTokens,
                temperature: b.temperature,
                signal,
                jobType: "speaker_segmentation",
                step: "segment_turns",
                schema: speakerTurnsOutputSchema,
                jsonSchema: speakerTurnsJsonSchema,
                schemaName: "SpeakerTurnsOutput",
                taskLabel: "speaker_segmentation"
              });
            })()
    )) as StructuredJsonResult<SpeakerTurnsOutput>;
    raw = res.raw;
    let turns: Turn[] | null = res.ok
      ? res.data.turns
          .map((t: { speaker: string; text: string }) => ({
            speaker: t.speaker.trim(),
            text: t.text
          }))
          .filter(
            (t: { speaker: string; text: string }) =>
              t.speaker.length > 0 && t.text.length > 0
          )
      : parseTurnsFromResponse(res.raw);
    if (!turns || turns.length === 0) {
      turns = parseTurnsFromResponse(raw);
    }
    if (!turns) {
      console.warn("[segment-speakers] invalid JSON from model", interviewId);
      return false;
    }

    turns = enforceSpeakerCardinality(turns, n);

    if (!validateTurnsCoverTranscript(turns, source)) {
      console.warn(
        "[segment-speakers] transcript coverage mismatch; applying turns anyway (length)",
        interviewId,
        turns.map((t) => t.text).join("").length,
        "vs",
        source.length
      );
    }

    const redactedText = reconstructCanonical(turns);

    await prisma.$transaction(async (tx) => {
      await tx.transcriptSegment.deleteMany({
        where: { transcriptId: transcript.id }
      });
      await tx.transcriptSegment.createMany({
        data: turns.map((t, sequenceIndex) => ({
          transcriptId: transcript.id,
          sequenceIndex,
          speakerLabel: t.speaker,
          startMs: null,
          rawText: t.text,
          redactedText: t.text
        }))
      });
      await tx.transcript.update({
        where: { id: transcript.id },
        data: { redactedText }
      });
    });

    console.log(
      "[segment-speakers] wrote",
      turns.length,
      "segments for interview",
      interviewId
    );
    return true;
  } catch (e) {
    console.error("[segment-speakers] LLM call failed", interviewId, e);
    return false;
  }
}
