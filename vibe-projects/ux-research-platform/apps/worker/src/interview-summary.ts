import {
  budgetForTask,
  completeOpenAiCompatibleChat,
  completeOpenAiCompatibleChatWithCascade,
  completeStructuredJson,
  completeStructuredJsonWithCascade,
  getChatCompletionEnv,
  interviewChunkNotesJsonSchema,
  interviewChunkNotesOutputSchema,
  interviewLlmTimeoutMs,
  resolveLlmModelForTask,
  type InterviewChunkNotesOutput,
  type LocalLlmChatResult,
  type StructuredJsonResult
} from "@ux-platform/ai";
import { openAiCascadeForWorkflowModel } from "./llm-completion.js";
import { runWithLlmTimeout } from "./util.js";

export type ChunkNotes = {
  facts: string[];
  painPoints: string[];
  needs: string[];
  quotes: string[];
};

function chunkTranscript(text: string, chunkChars: number): string[] {
  const t = text.trim();
  if (!t) return [];
  if (t.length <= chunkChars) return [t];
  const chunks: string[] = [];
  let i = 0;
  while (i < t.length) {
    let end = Math.min(i + chunkChars, t.length);
    if (end < t.length) {
      const slice = t.slice(i, end);
      const nl = slice.lastIndexOf("\n");
      if (nl > slice.length * 0.4) {
        end = i + nl + 1;
      }
    }
    const piece = t.slice(i, end).trim();
    if (piece.length > 0) chunks.push(piece);
    i = end;
  }
  return chunks;
}

function mergeNotes(parts: ChunkNotes[]): ChunkNotes {
  const facts = new Set<string>();
  const painPoints = new Set<string>();
  const needs = new Set<string>();
  const quotes = new Set<string>();
  for (const p of parts) {
    for (const x of p.facts) facts.add(x);
    for (const x of p.painPoints) painPoints.add(x);
    for (const x of p.needs) needs.add(x);
    for (const x of p.quotes) quotes.add(x);
  }
  return {
    facts: [...facts],
    painPoints: [...painPoints],
    needs: [...needs],
    quotes: [...quotes]
  };
}

async function mapChunkToNotes(
  client: unknown,
  model: string,
  chunk: string,
  themesFocus: string | undefined,
  timeoutMs: number,
  mapMaxTokens: number,
  mapTemp: number
): Promise<ChunkNotes> {
  const sys = `You are a UX research analyst. Return ONLY valid JSON with keys facts, painPoints, needs, quotes — each an array of short strings — for this transcript excerpt. No markdown fences.${
    themesFocus ? ` Prioritize themes: ${themesFocus}` : ""
  }`;
  const empty: ChunkNotes = { facts: [], painPoints: [], needs: [], quotes: [] };

  const cascade = openAiCascadeForWorkflowModel(model);
  if (!cascade.length && !client) {
    return empty;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const user =
      attempt === 0
        ? chunk.slice(0, 14000)
        : `${chunk.slice(0, 14000)}\n\n(Output strict JSON only; no prose.)`;

    const res = (await runWithLlmTimeout(
      timeoutMs,
      `interview map chunk (${model})`,
      signal => {
        if (cascade.length > 0) {
          return completeStructuredJsonWithCascade(cascade, {
            model,
            system: sys,
            user,
            maxTokens: mapMaxTokens,
            temperature: attempt === 0 ? mapTemp : 0.05,
            signal,
            jobType: "interview_summary",
            step: "chunk_map",
            schema: interviewChunkNotesOutputSchema,
            jsonSchema: interviewChunkNotesJsonSchema,
            schemaName: "InterviewChunkNotesOutput",
            taskLabel: "interview_chunk_map"
          });
        }
        const env = getChatCompletionEnv();
        if (!env?.baseUrl) {
          return Promise.resolve({
            ok: false as const,
            raw: "",
            error: "no_lm_target",
            path: "none"
          });
        }
        return completeStructuredJson(client, {
          baseUrl: env.baseUrl,
          apiKey: env.apiKey,
          model,
          system: sys,
          user,
          maxTokens: mapMaxTokens,
          temperature: attempt === 0 ? mapTemp : 0.05,
          signal,
          jobType: "interview_summary",
          step: "chunk_map",
          schema: interviewChunkNotesOutputSchema,
          jsonSchema: interviewChunkNotesJsonSchema,
          schemaName: "InterviewChunkNotesOutput",
          taskLabel: "interview_chunk_map"
        });
      }
    )) as StructuredJsonResult<InterviewChunkNotesOutput>;

    if (!res.ok) continue;

    const notes: ChunkNotes = {
      facts: res.data.facts.map((x: string) => String(x).trim()).filter(Boolean),
      painPoints: res.data.painPoints.map((x: string) => String(x).trim()).filter(Boolean),
      needs: res.data.needs.map((x: string) => String(x).trim()).filter(Boolean),
      quotes: res.data.quotes.map((x: string) => String(x).trim()).filter(Boolean)
    };
    const nonempty =
      notes.facts.length +
        notes.painPoints.length +
        notes.needs.length +
        notes.quotes.length >
      0;
    if (nonempty || attempt === 1) return nonempty ? notes : empty;
  }
  return empty;
}

async function reduceToSummary(
  client: unknown,
  model: string,
  notes: ChunkNotes,
  themesFocus: string | undefined,
  timeoutMs: number,
  maxTokens: number,
  temperature: number
): Promise<string> {
  const blob = JSON.stringify(notes);
  const sys =
    "You are a UX research analyst. Write a concise narrative summary in 2–4 paragraphs from the structured JSON notes. Focus on key points, user needs, pain points, and notable quotes. Output prose only (no JSON).";
  const user = `Structured notes:\n${blob.slice(0, 28000)}\n\n${
    themesFocus ? `Pay attention to these themes: ${themesFocus}\n` : ""
  }Write the summary.`;
  const cascade = openAiCascadeForWorkflowModel(model);
  const resp = await runWithLlmTimeout<LocalLlmChatResult>(
    timeoutMs,
    `interview reduce (${model})`,
    signal =>
      cascade.length > 0
        ? completeOpenAiCompatibleChatWithCascade(cascade, {
            model,
            system: sys,
            user,
            maxTokens,
            temperature,
            signal,
            jobType: "interview_summary",
            step: "reduce"
          })
        : completeOpenAiCompatibleChat(client, {
            model,
            system: sys,
            user,
            maxTokens,
            temperature,
            signal,
            jobType: "interview_summary",
            step: "reduce"
          })
  );
  return (resp.content ?? "").trim();
}

function summaryPassesQualityGate(summary: string, transcriptLen: number): boolean {
  const t = summary.trim();
  if (!t) return false;
  if (t.length < 40 && transcriptLen > 500) return false;
  const lower = t.toLowerCase();
  if (
    /^(i cannot|i can't|as an ai|i'm sorry)/i.test(lower) &&
    t.length < 200
  ) {
    return false;
  }
  return true;
}

/**
 * Map-reduce interview summary tuned for local LLMs.
 */
export async function summarizeInterviewTranscript(
  client: unknown,
  text: string,
  themesFocus?: string
): Promise<string> {
  const timeoutMs = interviewLlmTimeoutMs();
  const chunkBudget = budgetForTask("interview_chunk_map");
  const reduceBudget = budgetForTask("interview_reduce");
  const chunkModel = resolveLlmModelForTask("interview_chunk_map");
  const reduceModel = resolveLlmModelForTask("interview_reduce");
  const chunkChars = chunkBudget.chunkChars ?? 2200;

  const chunks = chunkTranscript(text, chunkChars);
  if (chunks.length === 0) return text.slice(0, 400);

  const perChunk: ChunkNotes[] = [];
  for (const ch of chunks) {
    perChunk.push(
      await mapChunkToNotes(
        client,
        chunkModel,
        ch,
        themesFocus,
        timeoutMs,
        chunkBudget.maxTokens,
        chunkBudget.temperature
      )
    );
  }
  const merged = mergeNotes(perChunk);
  let summary = await reduceToSummary(
    client,
    reduceModel,
    merged,
    themesFocus,
    timeoutMs,
    reduceBudget.maxTokens,
    reduceBudget.temperature
  );

  if (!summaryPassesQualityGate(summary, text.length)) {
    const hi = budgetForTask("interview_highlights");
    const fbCascade = openAiCascadeForWorkflowModel(reduceModel);
    const resp = await runWithLlmTimeout<LocalLlmChatResult>(
      timeoutMs,
      "interview summary fallback",
      signal =>
        fbCascade.length > 0
          ? completeOpenAiCompatibleChatWithCascade(fbCascade, {
              model: reduceModel,
              system:
                "You are a UX research analyst. Summarize the interview transcript in 2–4 concise paragraphs. Focus on key points, user needs, pain points, and notable quotes. Output only the summary.",
              user: themesFocus
                ? `${text.slice(0, hi.maxInputChars ?? 30_000)}\n\nThemes: ${themesFocus}`
                : text.slice(0, hi.maxInputChars ?? 30_000),
              maxTokens: Math.max(reduceBudget.maxTokens, 1024),
              temperature: 0.3,
              signal,
              jobType: "interview_summary",
              step: "fallback"
            })
          : completeOpenAiCompatibleChat(client, {
              model: reduceModel,
              system:
                "You are a UX research analyst. Summarize the interview transcript in 2–4 concise paragraphs. Focus on key points, user needs, pain points, and notable quotes. Output only the summary.",
              user: themesFocus
                ? `${text.slice(0, hi.maxInputChars ?? 30_000)}\n\nThemes: ${themesFocus}`
                : text.slice(0, hi.maxInputChars ?? 30_000),
              maxTokens: Math.max(reduceBudget.maxTokens, 1024),
              temperature: 0.3,
              signal,
              jobType: "interview_summary",
              step: "fallback"
            })
    );
    summary = (resp.content ?? "").trim();
  }

  if (!summaryPassesQualityGate(summary, text.length)) {
    return text.slice(0, 400);
  }
  return summary;
}
