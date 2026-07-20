import "./env-bootstrap.js";
import { Worker, Queue } from "bullmq";
import { getBullmqRedisConnection } from "./redis-bullmq-connection.js";
import { PrismaClient } from "@prisma/client";
import {
  budgetForTask,
  completeStructuredJsonWithCascade,
  createChatCascade,
  interviewHighlightsJsonSchema,
  interviewHighlightsOutputSchema,
  interviewThemesJsonSchema,
  interviewThemesOutputSchema,
  isRagEmbeddingConfigured,
  resolvePrimaryLlmModelId,
  resolveLlmModelForTask,
  workerLlmTimeoutMs,
  type InterviewHighlightsOutput,
  type ChatCascadeTarget,
  type InterviewThemesOutput,
  type StructuredJsonResult
} from "@ux-platform/ai";
import { registerWorkerOpenAiCascade } from "./llm-completion.js";
import { runWithLlmTimeout } from "./util.js";
import { runSynthesisWorkerJob } from "./synthesis-impl.js";
import { runReadmeRefreshJob, type ReadmeRefreshMode } from "./readme-refresh-impl.js";
import { processEmbeddingJob } from "./embeddings.js";
import { ingestInterviewPack, isOpenVikingEnabled } from "./openviking-client.js";
import { syncProjectMemoryToOpenViking } from "./openviking-memory-impl.js";
import { ensureRedisNoEvictionPolicy } from "./redis-eviction.js";
import { runSpeakerSegmentationJob } from "./segment-transcript-speakers.js";
import { summarizeInterviewTranscript } from "./interview-summary.js";

const connection = getBullmqRedisConnection();

await ensureRedisNoEvictionPolicy(connection);

const prisma = new PrismaClient();

const defaultLlmModel = resolvePrimaryLlmModelId();
const workerLlmCascade: ChatCascadeTarget[] = createChatCascade();
registerWorkerOpenAiCascade(workerLlmCascade);
const openaiClient = workerLlmCascade[0]?.client ?? null;

export const interviewAnalysisQueue = new Queue("interview-analysis", {
  connection
});

export const synthesisQueue = new Queue("synthesis", {
  connection
});

export const embeddingsQueue = new Queue("embeddings", {
  connection
});

export const readmeRefreshQueue = new Queue("readme-refresh", {
  connection
});

export const openvikingMemoryQueue = new Queue("openviking-memory", {
  connection
});

type Theme = { name: string; summary: string; confidence: number };

/**
 * Interview analysis: LLM summarization + verbatim highlight extraction (with dedupe).
 * Themes are produced in synthesis, not here.
 *
 * Synthesis worker (see synthesis-impl.ts): loads job inputs, refreshes embeddings, runs
 * pgvector RAG for highlights/transcript chunks, calls the LLM for the task, then a second
 * pass attaches evidenceSuggestions (highlight IDs constrained to the merged set).
 */

async function summarizeInterview(
  text: string,
  themesFocus?: string
): Promise<string> {
  if (!openaiClient) {
    return text.slice(0, 400);
  }
  return summarizeInterviewTranscript(openaiClient, text, themesFocus);
}

function chunkAnalysisText(text: string, chunkChars: number): string[] {
  const t = text.trim();
  if (!t) return [];
  const size = Math.max(800, chunkChars);
  if (t.length <= size) return [t];

  const chunks: string[] = [];
  let i = 0;
  while (i < t.length) {
    let end = Math.min(i + size, t.length);
    if (end < t.length) {
      const slice = t.slice(i, end);
      const para = slice.lastIndexOf("\n\n");
      const nl = slice.lastIndexOf("\n");
      if (para > slice.length * 0.35) {
        end = i + para + 2;
      } else if (nl > slice.length * 0.4) {
        end = i + nl + 1;
      }
    }
    const piece = t.slice(i, end).trim();
    if (piece) chunks.push(piece);
    i = end;
  }
  return chunks;
}

function normalizeLooseText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function coerceThemeRows(
  rows: Array<{ name: string; summary?: string; confidence?: number }>
): Theme[] {
  const byName = new Map<string, Theme>();
  for (const row of rows) {
    const name = String(row.name ?? "").trim();
    if (!name) continue;
    const key = normalizeLooseText(name);
    const next: Theme = {
      name,
      summary: typeof row.summary === "string" ? row.summary.trim() : "",
      confidence:
        typeof row.confidence === "number" &&
        row.confidence >= 0 &&
        row.confidence <= 1
          ? row.confidence
          : 0.7
    };
    const prev = byName.get(key);
    if (!prev) {
      byName.set(key, next);
      continue;
    }
    byName.set(key, {
      name: prev.name.length >= next.name.length ? prev.name : next.name,
      summary: prev.summary.length >= next.summary.length ? prev.summary : next.summary,
      confidence: Math.max(prev.confidence, next.confidence)
    });
  }
  return [...byName.values()].sort(
    (a, b) => b.confidence - a.confidence || a.name.localeCompare(b.name)
  );
}

function uniqueSourceQuotes(quotes: string[], sourceText: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of quotes) {
    const q = raw.trim();
    if (!q || !sourceText.includes(q)) continue;
    const key = normalizeLooseText(q);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
  }
  return out;
}

function mapQuotesToKnownCandidates(quotes: string[], candidates: string[]): string[] {
  const byNorm = new Map<string, string>();
  for (const q of candidates) {
    byNorm.set(normalizeLooseText(q), q);
  }
  const mapped: string[] = [];
  const seen = new Set<string>();
  for (const raw of quotes) {
    const existing = byNorm.get(normalizeLooseText(raw));
    if (!existing || seen.has(existing)) continue;
    seen.add(existing);
    mapped.push(existing);
  }
  return mapped;
}

async function extractThemes(text: string): Promise<Theme[]> {
  if (!openaiClient || workerLlmCascade.length === 0) {
    // No LLM client configured: skip theme extraction rather than creating stub themes.
    return [];
  }

  const tb = budgetForTask("interview_themes");
  const model = resolveLlmModelForTask("interview_themes");
  const inputCap = tb.maxInputChars ?? 30_000;
  const chunkChars = Math.min(tb.chunkChars ?? inputCap, inputCap);
  const chunks = chunkAnalysisText(text, chunkChars);
  if (chunks.length === 0) return [];

  const extractChunkThemes = async (
    user: string,
    step: string,
    system: string
  ): Promise<Theme[]> => {
    const res = (await runWithLlmTimeout(
      workerLlmTimeoutMs(),
      "Interview theme extraction",
      signal =>
        completeStructuredJsonWithCascade(workerLlmCascade, {
          model,
          system,
          user,
          maxTokens: tb.maxTokens,
          temperature: tb.temperature,
          signal,
          jobType: "interview_analysis",
          step,
          schema: interviewThemesOutputSchema,
          jsonSchema: interviewThemesJsonSchema,
          schemaName: "InterviewThemesOutput",
          taskLabel: "interview_themes"
        })
    )) as StructuredJsonResult<InterviewThemesOutput>;

    if (!res.ok) {
      console.warn("[interview_themes] structured extraction failed", res.error, res.path);
      return [];
    }
    return coerceThemeRows(res.data.themes);
  };

  const chunkSystem =
    chunks.length > 1
      ? `You are a UX research analyst. Extract 1–4 recurring themes from THIS interview excerpt only.
Return ONLY a single JSON object with key "themes" (array). Each element must have:
- "name": short theme title (a few words)
- "summary": 1–2 sentence description grounded in this excerpt
- "confidence": number between 0 and 1 (optional; omit or use 0.7 if unsure)`
      : `You are a UX research analyst. Extract 3–8 recurring themes from the interview transcript.
Return ONLY a single JSON object with key "themes" (array). Each element must have:
- "name": short theme title (a few words)
- "summary": 1–2 sentence description
- "confidence": number between 0 and 1 (optional; omit or use 0.7 if unsure)`;

  const chunkThemes: Theme[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const rows = await extractChunkThemes(
      chunks[i]!.slice(0, inputCap),
      chunks.length > 1 ? `themes_chunk_${i + 1}` : "themes",
      chunkSystem
    );
    chunkThemes.push(...rows);
  }

  const merged = coerceThemeRows(chunkThemes);
  if (merged.length === 0 || chunks.length === 1 || merged.length <= 8) {
    return merged.slice(0, 8);
  }

  const reduceUser = `Candidate recurring themes extracted from interview excerpts:
${merged
  .slice(0, 24)
  .map(
    t =>
      `- ${t.name} | confidence=${t.confidence.toFixed(2)} | ${t.summary || "No summary provided."}`
  )
  .join("\n")}

Consolidate these into the best 3–8 recurring themes for the full interview.`;
  const reduced = await extractChunkThemes(
    reduceUser.slice(0, inputCap),
    "themes_reduce",
    `You are a UX research analyst. Consolidate excerpt-level theme candidates into 3–8 recurring themes for the FULL interview.
Merge duplicates and near-duplicates. Keep broad recurring themes, not one-off details.
Return ONLY a single JSON object with key "themes" (array). Each element must have:
- "name": short theme title (a few words)
- "summary": 1–2 sentence description
- "confidence": number between 0 and 1 (optional; omit or use 0.7 if unsure)`
  );
  return (reduced.length > 0 ? reduced : merged).slice(0, 8);
}

async function extractHighlights(
  text: string,
  themesFocus?: string,
  source: "interview" | "feedback" = "interview"
): Promise<string[]> {
  if (!openaiClient || workerLlmCascade.length === 0) {
    return [];
  }

  const hb = budgetForTask("interview_highlights");
  const model = resolveLlmModelForTask("interview_highlights");
  const inputCap = hb.maxInputChars ?? 30_000;
  const chunkChars = Math.min(hb.chunkChars ?? inputCap, inputCap);
  const chunks = chunkAnalysisText(text, chunkChars);
  if (chunks.length === 0) return [];

  const systemBase =
    source === "feedback"
      ? "You are a UX research analyst. From the qualitative feedback text below, pick 5–12 short quotes that best capture user needs, pain points, and opportunities. EACH quote MUST be copied EXACTLY, character for character, from the feedback text. Do NOT paraphrase, summarize, or reorder words. The output strings must be literal substrings of the source text."
      : "You are a UX research analyst. From the interview transcript, pick 5–12 short quotes that best capture user needs, pain points, and opportunities. EACH quote MUST be copied EXACTLY, character for character, from the transcript. Do NOT paraphrase, summarize, or reorder words. The output strings must be literal substrings of the transcript text.";
  const extractChunkHighlights = async (
    user: string,
    step: string,
    system: string
  ): Promise<string[]> => {
    const res = (await runWithLlmTimeout(
      workerLlmTimeoutMs(),
      "Interview highlight extraction",
      signal =>
        completeStructuredJsonWithCascade(workerLlmCascade, {
          model,
          system,
          user,
          maxTokens: hb.maxTokens,
          temperature: hb.temperature,
          signal,
          jobType: "interview_analysis",
          step,
          schema: interviewHighlightsOutputSchema,
          jsonSchema: interviewHighlightsJsonSchema,
          schemaName: "InterviewHighlightsOutput",
          taskLabel: "interview_highlights"
        })
    )) as StructuredJsonResult<InterviewHighlightsOutput>;

    if (!res.ok) {
      console.warn("[interview_highlights] structured extraction failed", res.error, res.path);
      return [];
    }
    return res.data.quotes.map((q: string) => q.trim()).filter((q: string) => q.length > 0);
  };

  const chunkSystem = themesFocus
    ? `${systemBase} Prioritize quotes that are most relevant to these themes: ${themesFocus}. Return ONLY a JSON object: { "quotes": [ "...", ... ] } with 3–8 strings. No other keys or text.`
    : `${systemBase} Return ONLY a JSON object: { "quotes": [ "...", ... ] } with 3–8 strings. No other keys or text.`;

  const collected: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const quotes = await extractChunkHighlights(
      chunks[i]!.slice(0, inputCap),
      chunks.length > 1 ? `highlights_chunk_${i + 1}` : "highlights",
      chunkSystem
    );
    collected.push(...quotes);
  }

  const merged = uniqueSourceQuotes(collected, text);
  if (merged.length === 0 || chunks.length === 1 || merged.length <= 12) {
    return merged.slice(0, 12);
  }

  const reduceSystem = themesFocus
    ? `You are a UX research analyst. From the exact quote candidates below, choose the 5–12 best quotes most relevant to these themes: ${themesFocus}.
Use ONLY exact strings from the candidate list. Do NOT rewrite, shorten, or merge quotes.
Return ONLY a JSON object: { "quotes": [ "...", ... ] }.`
    : `You are a UX research analyst. From the exact quote candidates below, choose the best 5–12 quotes that capture user needs, pain points, and opportunities.
Use ONLY exact strings from the candidate list. Do NOT rewrite, shorten, or merge quotes.
Return ONLY a JSON object: { "quotes": [ "...", ... ] }.`;
  const reduceUser = `Candidate exact quotes copied from the source text:
${merged.slice(0, 40).map(q => `- ${q}`).join("\n")}`;
  const reduced = await extractChunkHighlights(
    reduceUser.slice(0, inputCap),
    "highlights_reduce",
    reduceSystem
  );
  const reducedMapped = mapQuotesToKnownCandidates(reduced, merged);
  return (reducedMapped.length > 0 ? reducedMapped : merged).slice(0, 12);
}

type InterviewAnalysisMode = "summary" | "highlights" | "both";

type AnalyzeInterviewOptions = {
  interviewId: string;
  mode?: InterviewAnalysisMode;
  themeIds?: string[];
  /** Free-text theme focus (e.g. draft workflow theme); does not require DB Theme rows. */
  themesFocusText?: string;
};

async function analyzeInterviewWithOptions({
  interviewId,
  mode = "both",
  themeIds,
  themesFocusText
}: AnalyzeInterviewOptions): Promise<void> {
  const interview = await prisma.interview.findUnique({
    where: { id: interviewId },
    include: {
      transcripts: true,
      project: true,
      highlights: true
    }
  });

  if (!interview || interview.transcripts.length === 0) {
    console.warn("Interview or transcript missing for analysis", interviewId);
    return;
  }

  // Skip if summary already exists and no focused refresh was requested.
  const hasThemesFocusText =
    typeof themesFocusText === "string" && themesFocusText.trim().length > 0;

  if (
    mode === "both" &&
    !themeIds?.length &&
    !hasThemesFocusText &&
    interview.summaryText
  ) {
    console.log(
      "Interview already analyzed (summary present), skipping",
      interviewId
    );
    return;
  }

  const transcript = interview.transcripts[0];
  const text = transcript.redactedText;

  let summary: string;

  // Resolve theme focus: explicit text (workflow drafts) or saved Theme rows.
  let themesFocus: string | undefined;
  if (hasThemesFocusText) {
    themesFocus = themesFocusText!.trim();
  } else if (themeIds && themeIds.length > 0) {
    const themes = await prisma.theme.findMany({
      where: {
        id: { in: themeIds },
        projectId: interview.projectId
      },
      select: { name: true }
    });
    if (themes.length > 0) {
      themesFocus = themes.map(t => t.name).join("; ");
    }
  }

  const shouldRunSummary = mode === "summary" || mode === "both";
  const shouldRunHighlights = false;
  const hasThemeFocus = !!themesFocus?.trim();
  const hasExistingSummary = !!interview.summaryText?.trim();
  const shouldGenerateSummary = shouldRunSummary && (!hasExistingSummary || hasThemeFocus);

  try {
    if (shouldGenerateSummary) {
      console.log(
        "[interview-analysis] generating summary for interview",
        interviewId,
        themesFocus ? `with themes: ${themesFocus}` : "with no theme focus"
      );
      summary = await summarizeInterview(text, themesFocus);
      await prisma.interview.update({
        where: { id: interview.id },
        data: { summaryText: summary }
      });
    } else {
      if (shouldRunSummary && hasExistingSummary && !hasThemeFocus) {
        console.log(
          "[interview-analysis] reusing existing summary for interview",
          interviewId,
          "(skip LLM summary regeneration)"
        );
      }
      summary = interview.summaryText ?? text.slice(0, 400);
    }

    void shouldRunHighlights;
  } catch (err) {
    console.error(
      "LLM analysis for interview failed, using stub summary:",
      err
    );
    summary = interview.summaryText ?? text.slice(0, 400);
  }

  if (isOpenVikingEnabled()) {
    try {
      const fresh = await prisma.interview.findUnique({
        where: { id: interviewId },
        include: {
          transcripts: true,
          highlights: { select: { quoteText: true } }
        }
      });
      const t = fresh?.transcripts[0];
      if (fresh && t) {
        await ingestInterviewPack({
          projectId: fresh.projectId,
          interviewId: fresh.id,
          transcriptExcerpt: t.redactedText,
          summaryText: fresh.summaryText ?? "",
          highlightQuotes: fresh.highlights.map(h => h.quoteText)
        });
      }
    } catch (e) {
      console.warn("[openviking] interview ingest failed:", e);
    }
  }

  // Theme extraction and theme-level evidence linking are intentionally not
  // performed here anymore. Themes are created later in the dedicated
  // synthesis workflows (e.g. the "extract-themes" task).
}

type AnalyzeFeedbackOptions = {
  feedbackItemId: string;
  mode?: InterviewAnalysisMode;
  themeIds?: string[];
  themesFocusText?: string;
};

async function analyzeFeedbackWithOptions({
  feedbackItemId,
  mode = "both",
  themeIds,
  themesFocusText
}: AnalyzeFeedbackOptions): Promise<void> {
  const item = await prisma.feedbackItem.findUnique({
    where: { id: feedbackItemId },
    include: {
      project: true,
      highlights: { select: { id: true, normalizedText: true, quoteText: true } }
    }
  });

  if (!item?.projectId) {
    console.warn("[feedback-analysis] missing feedback item or project", feedbackItemId);
    return;
  }

  const text = item.redactedBodyText.trim();
  if (!text.length) {
    console.warn("[feedback-analysis] empty body", feedbackItemId);
    return;
  }

  const hasThemesFocusText =
    typeof themesFocusText === "string" && themesFocusText.trim().length > 0;

  if (
    mode === "both" &&
    !themeIds?.length &&
    !hasThemesFocusText &&
    item.summaryText?.trim()
  ) {
    console.log(
      "[feedback-analysis] summary already present, skipping full pass",
      feedbackItemId
    );
    return;
  }

  let themesFocus: string | undefined;
  if (hasThemesFocusText) {
    themesFocus = themesFocusText!.trim();
  } else if (themeIds && themeIds.length > 0) {
    const themes = await prisma.theme.findMany({
      where: {
        id: { in: themeIds },
        projectId: item.projectId
      },
      select: { name: true }
    });
    if (themes.length > 0) {
      themesFocus = themes.map(t => t.name).join("; ");
    }
  }

  const shouldRunSummary = mode === "summary" || mode === "both";
  const shouldRunHighlights = mode === "highlights" || mode === "both";
  const hasThemeFocus = !!themesFocus?.trim();
  const hasExistingSummary = !!item.summaryText?.trim();
  const shouldGenerateSummary =
    shouldRunSummary && (!hasExistingSummary || hasThemeFocus);

  try {
    if (shouldGenerateSummary) {
      console.log(
        "[feedback-analysis] generating summary",
        feedbackItemId,
        themesFocus ? `themes: ${themesFocus}` : ""
      );
      const summary = await summarizeInterview(text, themesFocus);
      await prisma.feedbackItem.update({
        where: { id: item.id },
        data: { summaryText: summary }
      });
    } else if (shouldRunSummary && hasExistingSummary && !hasThemeFocus) {
      console.log(
        "[feedback-analysis] keeping existing summary",
        feedbackItemId
      );
    }
  } catch (err) {
    console.error("[feedback-analysis] summary failed:", err);
  }

  if (shouldRunHighlights) {
    try {
      const quotes = await extractHighlights(text, themesFocus, "feedback");
      const existingNorm = new Set(
        item.highlights.map(h => (h.normalizedText || h.quoteText).trim().toLowerCase())
      );
      for (const quote of quotes) {
        const q = quote.trim();
        if (!q) continue;
        const norm = q.toLowerCase();
        if (existingNorm.has(norm)) continue;
        const idx = text.indexOf(q);
        await prisma.highlight.create({
          data: {
            projectId: item.projectId,
            feedbackItemId: item.id,
            quoteText: q,
            normalizedText: q,
            startCharIndex: idx >= 0 ? idx : null,
            endCharIndex: idx >= 0 ? idx + q.length : null
          }
        });
        existingNorm.add(norm);
      }
    } catch (err) {
      console.error("[feedback-analysis] highlights failed:", err);
    }
  }
}

async function analyzeInterview(interviewId: string): Promise<void> {
  return analyzeInterviewWithOptions({ interviewId, mode: "both" });
}

/** Re-run highlight extraction only (no summary LLM when summary already exists). */
async function analyzeInterviewHighlightsOnly(interviewId: string): Promise<void> {
  return analyzeInterviewWithOptions({ interviewId, mode: "highlights" });
}

async function analyzeInterviewForThemeFocus(
  interviewId: string,
  themesFocusText: string
): Promise<void> {
  return analyzeInterviewWithOptions({
    interviewId,
    mode: "highlights",
    themesFocusText
  });
}

new Worker(
  "interview-analysis",
  async job => {
    const data = job.data as any;

    const interviewId =
      typeof data === "string" ? data : (data?.interviewId as string);
    const modeRaw =
      typeof data === "object" && data?.mode ? String(data.mode) : "both";
    const mode: InterviewAnalysisMode =
      modeRaw === "summary" || modeRaw === "highlights" || modeRaw === "both"
        ? modeRaw
        : "both";
    const themeIds: string[] | undefined =
      typeof data === "object" && Array.isArray(data?.themeIds)
        ? (data.themeIds as string[])
        : undefined;
    const themesFocusText: string | undefined =
      typeof data === "object" && typeof data?.themesFocusText === "string"
        ? (data.themesFocusText as string)
        : undefined;
    const speakerCount: number | undefined =
      typeof data === "object" && typeof data?.speakerCount === "number"
        ? data.speakerCount
        : undefined;
    const feedbackItemId =
      typeof data === "object" && typeof data?.feedbackItemId === "string"
        ? (data.feedbackItemId as string).trim()
        : "";

    console.log(
      "[interview-analysis] received job",
      job.id,
      "interviewId=",
      interviewId,
      "feedbackItemId=",
      feedbackItemId,
      "mode=",
      modeRaw,
      "themeIds=",
      themeIds && themeIds.length > 0 ? JSON.stringify(themeIds) : "[]",
      "themesFocusText=",
      themesFocusText ? themesFocusText.slice(0, 80) : "",
      "speakerCount=",
      speakerCount ?? ""
    );

    if (feedbackItemId) {
      if (modeRaw === "segment-speakers") {
        console.warn(
          "[interview-analysis] ignoring segment-speakers for feedback job",
          job.id
        );
        return;
      }
      await analyzeFeedbackWithOptions({
        feedbackItemId,
        mode,
        themeIds,
        themesFocusText
      });
      console.log("[interview-analysis] completed feedback job", job.id);
      return;
    }

    if (modeRaw === "segment-speakers") {
      if (speakerCount == null || !interviewId) {
        console.warn(
          "[segment-speakers] missing speakerCount or interviewId",
          job.id
        );
        return;
      }
      const segmentedOk = await runSpeakerSegmentationJob(
        prisma,
        openaiClient,
        resolveLlmModelForTask("speaker_segmentation"),
        interviewId,
        speakerCount
      );
      if (segmentedOk && isOpenVikingEnabled()) {
        try {
          const fresh = await prisma.interview.findUnique({
            where: { id: interviewId },
            include: {
              transcripts: true,
              highlights: { select: { quoteText: true } }
            }
          });
          const t = fresh?.transcripts[0];
          if (fresh && t) {
            await ingestInterviewPack({
              projectId: fresh.projectId,
              interviewId: fresh.id,
              transcriptExcerpt: t.redactedText,
              summaryText: fresh.summaryText ?? "",
              highlightQuotes: fresh.highlights.map(h => h.quoteText)
            });
          }
        } catch (e) {
          console.warn("[openviking] interview ingest after segment-speakers failed:", e);
        }
      }
      if (isRagEmbeddingConfigured()) {
        try {
          await embeddingsQueue.add("embed", {
            kind: "interview",
            interviewId
          });
        } catch (e) {
          console.warn(
            "[interview-analysis] interview embeddings queue add failed:",
            e
          );
        }
      }
      console.log("[interview-analysis] completed segment-speakers job", job.id);
      return;
    }

    await analyzeInterviewWithOptions({
      interviewId,
      mode,
      themeIds,
      themesFocusText
    });
    if (isRagEmbeddingConfigured()) {
      try {
        await embeddingsQueue.add("embed", {
          kind: "interview",
          interviewId
        });
      } catch (e) {
        console.warn("[interview-analysis] interview embeddings queue add failed:", e);
      }
    }
    console.log("[interview-analysis] completed job", job.id);
  },
  { connection }
);

new Worker(
  "synthesis",
  async job => {
    const { synthesisJobId } = job.data as {
      synthesisJobId: string;
    };

    try {
      const counts = await synthesisQueue.getJobCounts(
        "wait",
        "active",
        "delayed",
        "failed",
        "completed"
      );
      console.log("Synthesis worker: queue counts", JSON.stringify(counts));
    } catch (err) {
      console.warn(
        "Synthesis worker: failed to read queue counts",
        err instanceof Error ? err.message : String(err)
      );
    }

    console.log("Synthesis worker: starting job", job.id, "synthesisJobId=", synthesisJobId);

    await runSynthesisWorkerJob(
      prisma,
      openaiClient,
      defaultLlmModel,
      synthesisJobId,
      analyzeInterview,
      analyzeInterviewHighlightsOnly,
      analyzeInterviewForThemeFocus
    );

    console.log("Synthesis worker: finished job", job.id, "synthesisJobId=", synthesisJobId);
  },
  { connection }
);

new Worker(
  "readme-refresh",
  async job => {
    const data = job.data as { projectId?: string; mode?: string };
    const projectId =
      typeof data?.projectId === "string" ? data.projectId.trim() : "";
    const mode: ReadmeRefreshMode =
      data?.mode === "bootstrap" ? "bootstrap" : "refresh";
    if (!projectId) {
      console.warn("[readme-refresh] missing projectId", job.id);
      return;
    }
    console.log(
      "[readme-refresh] starting job",
      job.id,
      "projectId=",
      projectId,
      "mode=",
      mode
    );
    try {
      await runReadmeRefreshJob(
        prisma,
        openaiClient,
        resolveLlmModelForTask("readme_refresh"),
        projectId,
        mode
      );
      console.log("[readme-refresh] completed job", job.id);
    } catch (e) {
      console.error("[readme-refresh] job failed", job.id, e);
      throw e;
    }
  },
  { connection }
);

new Worker(
  "openviking-memory",
  async job => {
    const data = job.data as { projectId?: string };
    const projectId = typeof data?.projectId === "string" ? data.projectId.trim() : "";
    if (!projectId) {
      console.warn("[openviking-memory] missing projectId", job.id);
      return;
    }
    console.log("[openviking-memory] starting job", job.id, "projectId=", projectId);
    await syncProjectMemoryToOpenViking(prisma, projectId);
    console.log("[openviking-memory] completed job", job.id);
  },
  { connection }
);

new Worker(
  "embeddings",
  async job => {
    const data = job.data as
      | { kind: "highlight"; highlightId: string }
      | { kind: "interview"; interviewId: string };
    if (!isRagEmbeddingConfigured()) {
      console.log("[embeddings] skip job (RAG embedding not configured)", job.id);
      return;
    }
    try {
      await processEmbeddingJob(
        prisma,
        "",
        data
      );
      console.log("[embeddings] completed job", job.id);
    } catch (e) {
      console.error("[embeddings] job failed", job.id, e);
      throw e;
    }
  },
  { connection }
);

const llmBootLabel =
  workerLlmCascade.length > 1
    ? `(LLM cascade ${workerLlmCascade.map(t => t.env.source).join(" → ")})`
    : openaiClient
      ? "(LLM single OpenAI-compatible backend)"
      : "(LLM stub: set LM_SERVER_BASE_URL and/or GROQ_API_KEY)";

console.log("Worker started: interview-analysis queue", llmBootLabel);

console.log("Worker started: synthesis queue", llmBootLabel);

console.log("Worker started: readme-refresh queue");

console.log("Worker started: openviking-memory queue");

console.log(
  "Worker started: embeddings queue",
  isRagEmbeddingConfigured()
    ? "(RAG embeddings: Ollama-compatible local / LM_SERVER_*)"
    : "(skip: set LM_SERVER_BASE_URL + LM_SERVER_EMBEDDING_MODEL; EMBEDDING_PROVIDER=ollama)"
);

