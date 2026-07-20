import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { runWorkflowSynthesisJob } from "./workflow-synthesis.js";
import {
  budgetForTask,
  completeOpenAiCompatibleChat,
  completeOpenAiCompatibleChatWithCascade,
  embedTextsForRag,
  isOpenVikingSupplementalEnabled,
  isRagEmbeddingConfigured,
  parseJsonLooseLogged,
  resolveGoogleGenerativeLanguageApiKey,
  resolveLlmModelForTask,
  workerLlmTimeoutMs,
  type LocalLlmChatParams,
  type LocalLlmChatResult
} from "@ux-platform/ai";
import { runWithLlmTimeout, workflowLlmTimeoutMs } from "./util.js";
import {
  chatCompletionWorkflow,
  isWorkflowLlmConfigured,
  openAiCascadeForWorkflowModel
} from "./llm-completion.js";
import {
  searchSimilarEmbeddings,
  RESEARCH_EMBEDDING_DIMENSION
} from "./rag-pg.js";
import { embedHighlightForRag, embedInterviewForRag, normalizeEmbeddingForStorage } from "./embeddings.js";
import {
  augmentPromptWithOpenViking,
  isOpenVikingEnabled,
  type OpenVikingSynthesisTrace
} from "./openviking-client.js";
import { findChunkIdsForHighlights } from "@ux-platform/db/src/chunk-evidence";
import {
  formatUnifiedRetrievalForPrompt,
  searchUnifiedProjectRetrieval
} from "@ux-platform/db/src/unified-project-retrieval";

type LoadedSynthesisJob = Prisma.SynthesisJobGetPayload<{
  include: { project: true; roleProfile: true };
}>;

function attachOpenVikingTrace(
  outputData: any,
  trace: OpenVikingSynthesisTrace | null
): any {
  if (!trace) return outputData;
  if (outputData != null && typeof outputData === "object" && !Array.isArray(outputData)) {
    return { ...outputData, openVikingTrace: trace };
  }
  if (typeof outputData === "string") {
    const parsed = parseSynthesisModelJson(outputData);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ...parsed, openVikingTrace: trace };
    }
  }
  return { openVikingTrace: trace };
}

function parseSynthesisModelJson(raw: string): unknown | null {
  const parsed = parseJsonLooseLogged<unknown>(raw, "synthesis_legacy");
  return parsed.ok ? parsed.value : null;
}

type NormalizedEvidenceSource = {
  sourceId: string;
  provider: "openviking";
  uri: string;
  contextId: string;
  title?: string;
  snippet?: string;
  score?: number;
};

function toSynthesisMarkdown(task: string, parsed: any, raw: string): string {
  if (parsed && typeof parsed === "object") {
    return [
      `# Synthesis output`,
      ``,
      `- task: ${task}`,
      `- generatedAt: ${new Date().toISOString()}`,
      ``,
      "```json",
      JSON.stringify(parsed, null, 2),
      "```"
    ].join("\n");
  }
  const text = raw.trim();
  if (text) return text;
  return `# Synthesis output\n\nTask: ${task}\n\n(No output content.)`;
}

async function persistSynthesisDocument(
  prisma: PrismaClient,
  synthesisJob: { id: string; projectId: string; task: string },
  raw: string,
  outputData: any
): Promise<void> {
  const parsed = typeof outputData === "string" ? null : outputData;
  await prisma.projectDocument.create({
    data: {
      projectId: synthesisJob.projectId,
      title: `Synthesis ${synthesisJob.task}`,
      kind: `synthesis-${synthesisJob.task}`,
      status: "completed",
      origin: "classic_workbench",
      contentMarkdown: toSynthesisMarkdown(synthesisJob.task, parsed, raw),
      contentJson: parsed ?? undefined,
      sourceSynthesisJobId: synthesisJob.id
    }
  });
}

function toStableSourceId(uri: string, contextId: string): string {
  return `ov_${Buffer.from(`${uri}|${contextId}`).toString("base64url").slice(0, 24)}`;
}

function normalizeOpenVikingSources(findRes: unknown): NormalizedEvidenceSource[] {
  if (!findRes || typeof findRes !== "object") return [];
  const bag = findRes as Record<string, unknown>;
  const candidates = ["hits", "results", "items", "documents", "matches"]
    .map(key => bag[key])
    .find(Array.isArray);
  if (!Array.isArray(candidates)) return [];
  const mapped: Array<NormalizedEvidenceSource | null> = candidates
    .slice(0, 20)
    .map((item, index): NormalizedEvidenceSource | null => {
      if (!item || typeof item !== "object") return null;
      const hit = item as Record<string, unknown>;
      const uri =
        typeof hit.uri === "string"
          ? hit.uri
          : typeof hit.path === "string"
            ? hit.path
            : "";
      if (!uri) return null;
      const contextId =
        typeof hit.contextId === "string"
          ? hit.contextId
          : `hit_${index + 1}`;
      const score = typeof hit.score === "number" ? hit.score : undefined;
      const title = typeof hit.title === "string" ? hit.title : undefined;
      const snippet = typeof hit.snippet === "string" ? hit.snippet : undefined;
      return {
        sourceId: toStableSourceId(uri, contextId),
        provider: "openviking" as const,
        uri,
        contextId,
        title,
        snippet,
        score
      };
    });
  return mapped.filter(Boolean) as NormalizedEvidenceSource[];
}

export function extractUserInstructions(
  inputs: any[],
  legacyRaw: string | null | undefined
): string {
  const fromInputs = inputs
    .filter((x: any) => x?.entityType === "instructions" && typeof x.text === "string")
    .map((x: any) => x.text.trim())
    .filter(Boolean)
    .join("\n\n");
  if (fromInputs.trim()) return fromInputs.trim();
  return (legacyRaw ?? "").trim();
}

function taskInstructionFor(task: string): string {
  if (task === "extract-observations" || task === "extract-themes") {
    return (
      `Return ONLY valid JSON with key "observations". Include only observations clearly grounded in the evidence; merge near-duplicates. ` +
      `Each observation MUST have: id (short stable string), title (8–140 chars), statement (40–420 chars: interpretation, not quote summary, not solutioning), ` +
      `kind (behavior|friction|need|expectation|mental_model|pattern), whyItMatters (20–240 chars), confidence ("low"|"medium"|"high"), evidenceStrength ("weak"|"moderate"|"strong"), ` +
      `optional uncertainty, optional themeIds from the Theme catalog (exact ids in brackets), optional codes, chunkIds and/or highlightIds from evidence. ` +
      `Return ONLY valid JSON, no markdown fences.`
    );
  }
  if (task === "create-recommendations" || task === "create-roadmap-recommendations") {
    return (
      `Generate 3–8 research-backed recommendations as JSON under key "recommendations". ` +
      `Each MUST include: title (8–140 chars), action (20–240 chars), surface (3–120 chars, specific area), goal (12–200 chars outcome), rationale (20–280 chars), ` +
      `optional id, status, observationIds when observations are in scope. Legacy key "roadmapItems" is accepted. ` +
      `Do not restate observations without adding action + surface + goal. Return ONLY valid JSON, no markdown fences.`
    );
  }
  if (task === "create-roadmap-items") {
    return `Generate 3–8 strategic roadmap items as JSON under key "roadmapItems", each with id (short stable string), title, description, and status. These are planning commitments, not one-off research recommendations. Return ONLY valid JSON, no markdown fences.`;
  }
  if (task === "ux-research-report") {
    return `You are producing a structured UX research deliverable as JSON only (no markdown fences). Use this exact top-level shape:
{
  "researchPlan": {
    "primaryQuestions": string[],
    "methodsNote": string,
    "participantNote": string,
    "accessibilityNote": string
  },
  "personas": { "id": string, "name": string, "demographics": string, "goals": string[], "painPoints": string[], "behaviors": string, "quoteHints": string[] }[],
  "journey": { "id": string, "stage": string, "userGoal": string, "touchpoints": string, "painPoints": string, "opportunities": string }[],
  "usabilityPlan": {
    "objectives": string[],
    "tasks": { "id": string, "name": string, "scenario": string, "successCriteria": string, "metricsNote": string }[]
  },
  "recommendations": { "id": string, "title": string, "rationale": string, "priority": "high"|"medium"|"low", "effort": "low"|"medium"|"high" }[]
}
Base every field on the provided interview and highlight evidence. Include accessibility and inclusive design in researchPlan.accessibilityNote.`;
  }
  return `Write a concise narrative summary of the most important findings, focusing on user needs, pain points, and opportunities. Plain text or markdown is fine.`;
}

function themeTextTokens(theme: any): Set<string> {
  const text = `${theme?.name ?? ""} ${theme?.summary ?? ""} ${theme?.title ?? ""} ${theme?.statement ?? ""} ${theme?.whyItMatters ?? ""}`;
  return new Set((text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter(Boolean));
}

/** Drop observations whose name+summary overlap strongly (Jaccard on word tokens). */
function dedupeOverlappingThemes(parsed: any, jaccardThreshold = 0.52): void {
  const src = Array.isArray(parsed?.observations)
    ? parsed.observations
    : parsed?.themes;
  if (!Array.isArray(src)) return;
  const incoming = src.filter((t: any) => t && typeof t === "object");
  const kept: any[] = [];
  for (const t of incoming) {
    const ta = themeTextTokens(t);
    let duplicate = false;
    for (const k of kept) {
      const tb = themeTextTokens(k);
      if (ta.size === 0 && tb.size === 0) continue;
      let inter = 0;
      for (const x of ta) {
        if (tb.has(x)) inter += 1;
      }
      const uni = ta.size + tb.size - inter;
      const j = uni === 0 ? 0 : inter / uni;
      if (j >= jaccardThreshold) {
        duplicate = true;
        break;
      }
    }
    if (!duplicate) kept.push(t);
  }
  if (kept.length !== incoming.length) {
    console.warn(
      "[synthesis] extract-observations: deduped overlapping items",
      incoming.length - kept.length,
      "removed"
    );
  }
  parsed.observations = kept;
  parsed.themes = kept;
}

function assignStableIds(task: string, parsed: any): void {
  if (!parsed || typeof parsed !== "object") return;
  if (
    (task === "extract-observations" || task === "extract-themes") &&
    (Array.isArray(parsed.observations) || Array.isArray(parsed.themes))
  ) {
    const list = Array.isArray(parsed.observations)
      ? parsed.observations
      : parsed.themes;
    const next = (list as any[]).map((t: any, i: number) => ({
      ...t,
      id: typeof t?.id === "string" && t.id.trim() ? t.id.trim() : `obs_${i}`
    }));
    parsed.observations = next;
    parsed.themes = next;
  }
  if (
    (task === "create-recommendations" || task === "create-roadmap-recommendations") &&
    (Array.isArray(parsed.recommendations) || Array.isArray(parsed.roadmapItems))
  ) {
    const list = Array.isArray(parsed.recommendations)
      ? parsed.recommendations
      : parsed.roadmapItems;
    const next = (list as any[]).map((t: any, i: number) => ({
      ...t,
      id: typeof t?.id === "string" && t.id.trim() ? t.id.trim() : `rec_${i}`
    }));
    parsed.recommendations = next;
  }
  if (task === "create-roadmap-items" && Array.isArray(parsed.roadmapItems)) {
    parsed.roadmapItems = parsed.roadmapItems.map((t: any, i: number) => ({
      ...t,
      id: typeof t?.id === "string" && t.id.trim() ? t.id.trim() : `roadmap_${i}`
    }));
  }
  if (task === "ux-research-report") {
    if (Array.isArray(parsed.personas)) {
      parsed.personas = parsed.personas.map((p: any, i: number) => ({
        ...p,
        id: typeof p?.id === "string" && p.id.trim() ? p.id.trim() : `persona_${i}`
      }));
    }
    if (Array.isArray(parsed.journey)) {
      parsed.journey = parsed.journey.map((p: any, i: number) => ({
        ...p,
        id: typeof p?.id === "string" && p.id.trim() ? p.id.trim() : `journey_${i}`
      }));
    }
    if (parsed.usabilityPlan?.tasks && Array.isArray(parsed.usabilityPlan.tasks)) {
      parsed.usabilityPlan.tasks = parsed.usabilityPlan.tasks.map((p: any, i: number) => ({
        ...p,
        id: typeof p?.id === "string" && p.id.trim() ? p.id.trim() : `utask_${i}`
      }));
    }
    if (Array.isArray(parsed.recommendations)) {
      parsed.recommendations = parsed.recommendations.map((p: any, i: number) => ({
        ...p,
        id: typeof p?.id === "string" && p.id.trim() ? p.id.trim() : `rec_${i}`
      }));
    }
  }
}

function buildDraftEvidenceContext(task: string, parsed: any): string {
  const lines: string[] = [];
  const obsList =
    task === "extract-observations" || task === "extract-themes"
      ? Array.isArray(parsed?.observations)
        ? parsed.observations
        : parsed?.themes
      : null;
  if (
    (task === "extract-observations" || task === "extract-themes") &&
    Array.isArray(obsList)
  ) {
    for (const t of obsList) {
      lines.push(
        `- itemId: ${t.id}, kind: observation, name: ${t.name ?? ""}, summary: ${String(t.summary ?? "").slice(0, 200)}`
      );
    }
  } else if (
    (task === "create-recommendations" || task === "create-roadmap-recommendations") &&
    (Array.isArray(parsed?.recommendations) || Array.isArray(parsed?.roadmapItems))
  ) {
    const list = Array.isArray(parsed.recommendations)
      ? parsed.recommendations
      : parsed.roadmapItems;
    for (const t of list ?? []) {
      lines.push(
        `- itemId: ${t.id}, kind: recommendation, title: ${t.title ?? ""}, description: ${String(t.description ?? "").slice(0, 200)}`
      );
    }
  } else if (task === "create-roadmap-items" && Array.isArray(parsed?.roadmapItems)) {
    for (const t of parsed.roadmapItems) {
      lines.push(
        `- itemId: ${t.id}, kind: roadmap, title: ${t.title ?? ""}, description: ${String(t.description ?? "").slice(0, 200)}`
      );
    }
  } else if (task === "ux-research-report" && parsed && typeof parsed === "object") {
    lines.push(
      `- itemId: researchPlan, kind: researchPlan, summary: questions + methods + participants + accessibility`
    );
    for (const p of parsed.personas ?? []) {
      lines.push(
        `- itemId: ${p.id}, kind: persona, text: ${p.name ?? ""} ${String(p.demographics ?? "").slice(0, 120)}`
      );
    }
    for (const p of parsed.journey ?? []) {
      lines.push(
        `- itemId: ${p.id}, kind: journey, text: ${p.stage ?? ""} ${String(p.userGoal ?? "").slice(0, 120)}`
      );
    }
    for (const p of parsed.usabilityPlan?.tasks ?? []) {
      lines.push(
        `- itemId: ${p.id}, kind: usabilityTask, text: ${p.name ?? ""} ${String(p.scenario ?? "").slice(0, 120)}`
      );
    }
    for (const p of parsed.recommendations ?? []) {
      lines.push(
        `- itemId: ${p.id}, kind: recommendation, text: ${p.title ?? ""} ${String(p.rationale ?? "").slice(0, 120)}`
      );
    }
  }
  return lines.join("\n");
}

function collectCandidateItems(task: string, parsed: any): any[] {
  if (task === "extract-observations" || task === "extract-themes") {
    return Array.isArray(parsed?.observations)
      ? parsed.observations
      : parsed?.themes ?? [];
  }
  if (task === "create-recommendations" || task === "create-roadmap-recommendations") {
    if (Array.isArray(parsed?.recommendations)) return parsed.recommendations;
    return parsed?.roadmapItems ?? [];
  }
  if (task === "create-roadmap-items") return parsed?.roadmapItems ?? [];
  return [];
}

function countEvidenceCoverage(
  task: string,
  parsed: any,
  suggestions: { itemId: string; highlightIds: string[] }[]
): { expected: number; covered: number } {
  const map = new Map(suggestions.map(s => [s.itemId, s.highlightIds.length]));
  let expected = 0;
  let covered = 0;
  if (task === "extract-observations" || task === "extract-themes") {
    const list = Array.isArray(parsed?.observations)
      ? parsed.observations
      : parsed?.themes ?? [];
    for (const t of list) {
      expected += 1;
      if ((map.get(t.id) ?? 0) > 0) covered += 1;
    }
  } else if (task === "create-recommendations" || task === "create-roadmap-recommendations") {
    const list = Array.isArray(parsed?.recommendations)
      ? parsed.recommendations
      : parsed?.roadmapItems ?? [];
    for (const t of list) {
      expected += 1;
      if ((map.get(t.id) ?? 0) > 0) covered += 1;
    }
  } else if (task === "create-roadmap-items") {
    for (const t of parsed?.roadmapItems ?? []) {
      expected += 1;
      if ((map.get(t.id) ?? 0) > 0) covered += 1;
    }
  } else if (task === "ux-research-report" && parsed) {
    const ids: string[] = ["researchPlan"];
    for (const p of parsed.personas ?? []) ids.push(p.id);
    for (const p of parsed.journey ?? []) ids.push(p.id);
    for (const p of parsed.usabilityPlan?.tasks ?? []) ids.push(p.id);
    for (const p of parsed.recommendations ?? []) ids.push(p.id);
    for (const id of ids) {
      expected += 1;
      if ((map.get(id) ?? 0) > 0) covered += 1;
    }
  }
  return { expected, covered };
}

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter(Boolean);
}

function itemText(task: string, item: any): string {
  if (!item || typeof item !== "object") return "";
  if (task === "extract-observations" || task === "extract-themes") {
    return `${item.name ?? ""} ${item.summary ?? ""}`.trim();
  }
  if (task === "create-recommendations" || task === "create-roadmap-recommendations") {
    return `${item.title ?? ""} ${item.description ?? ""}`.trim();
  }
  if (task === "create-roadmap-items") {
    return `${item.title ?? ""} ${item.description ?? ""}`.trim();
  }
  return JSON.stringify(item);
}

function fallbackEvidenceSuggestions(
  task: string,
  parsed: any,
  highlights: { id: string; quoteText: string }[],
  existing: { itemId: string; highlightIds: string[] }[]
): { itemId: string; highlightIds: string[] }[] {
  const existingMap = new Map(existing.map(x => [x.itemId, x.highlightIds]));
  const maxPerItem = 3;
  const items =
    task === "extract-observations" || task === "extract-themes"
      ? Array.isArray(parsed?.observations)
        ? parsed.observations
        : parsed?.themes ?? []
      : task === "create-recommendations" || task === "create-roadmap-recommendations"
        ? Array.isArray(parsed?.recommendations)
          ? parsed.recommendations
          : parsed?.roadmapItems ?? []
        : task === "create-roadmap-items"
          ? parsed?.roadmapItems ?? []
          : [];
  if (!Array.isArray(items) || items.length === 0 || highlights.length === 0) return existing;

  const highlightTokens = highlights.map(h => ({
    id: h.id,
    tokens: new Set(tokenize(h.quoteText))
  }));

  for (const item of items) {
    const itemId = typeof item?.id === "string" ? item.id : "";
    if (!itemId || (existingMap.get(itemId)?.length ?? 0) > 0) continue;
    const tokens = tokenize(itemText(task, item));
    if (tokens.length === 0) continue;
    const scored = highlightTokens
      .map(h => {
        let overlap = 0;
        for (const t of tokens) {
          if (h.tokens.has(t)) overlap += 1;
        }
        return { id: h.id, score: overlap };
      })
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, maxPerItem)
      .map(x => x.id);
    if (scored.length > 0) {
      existingMap.set(itemId, scored);
    }
  }

  return Array.from(existingMap.entries()).map(([itemId, highlightIds]) => ({
    itemId,
    highlightIds
  }));
}

async function embedQueryForRag(_apiKeyUnused: string, text: string): Promise<number[] | null> {
  const q = text.slice(0, 8000);
  if (!q.trim()) return null;
  try {
    const vecs = await embedTextsForRag([q]);
    const v = vecs[0];
    if (!v?.length) return null;
    return normalizeEmbeddingForStorage(v);
  } catch (e) {
    console.warn("[synthesis] RAG query embed failed:", e);
    return null;
  }
}

function completeWorkerOpenAiChat(
  openaiClient: unknown,
  req: LocalLlmChatParams
): Promise<LocalLlmChatResult> {
  const cascade = openAiCascadeForWorkflowModel(req.model);
  if (cascade.length > 0) {
    return completeOpenAiCompatibleChatWithCascade(cascade, req);
  }
  return completeOpenAiCompatibleChat(openaiClient, req);
}

async function runEvidenceSelection(params: {
  openaiClient: unknown;
  modelToUse: string;
  draftContext: string;
  highlights: { id: string; quoteText: string }[];
  label: string;
}): Promise<{ itemId: string; highlightIds: string[] }[]> {
  const allowedHighlightIds = new Set(params.highlights.map(h => h.id));
  if (allowedHighlightIds.size === 0 || !params.draftContext.trim()) return [];

  const quoteCap = 420;
  const evidenceContext = params.highlights
    .map(
      h =>
        `[${h.id}] "${(h.quoteText ?? "").slice(0, quoteCap)}${(h.quoteText ?? "").length > quoteCap ? "…" : ""}"`
    )
    .join("\n");

  const maxHighlightsPerItem = 4;
  const evidenceBudget = budgetForTask("evidence_selection");
  const evidenceModel = resolveLlmModelForTask("evidence_selection");
  const secondResp = await runWithLlmTimeout(
    workerLlmTimeoutMs(),
    "Evidence selection LLM",
    signal =>
      completeWorkerOpenAiChat(params.openaiClient, {
        model: evidenceModel || params.modelToUse,
        system: `You are a UX research analyst. Given draft ${params.label} and a list of highlights (each with an ID and quote), pick 2–4 highlight IDs that best support EACH draft item. Return ONLY valid JSON in this exact shape: { "evidenceSuggestions": [ { "itemId": "<draft item id>", "highlightIds": ["<id1>", "<id2>"] } ] }. Use only the highlight IDs listed below. Include each draft item at most once.`,
        user: `Draft items:\n${params.draftContext}\n\nAvailable highlights (use only these IDs):\n${evidenceContext}`,
        maxTokens: evidenceBudget.maxTokens,
        temperature: evidenceBudget.temperature,
        signal,
        jobType: "synthesis",
        step: "evidence_selection"
      })
  );

  const secondRaw = secondResp.content ?? "";
  const secondCleaned = secondRaw.replace(/^```json?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    const secondParsed = JSON.parse(secondCleaned);
    const raw = Array.isArray(secondParsed?.evidenceSuggestions)
      ? secondParsed.evidenceSuggestions
      : [];
    return raw
      .filter(
        (x: any) =>
          x &&
          typeof x === "object" &&
          typeof x.itemId === "string" &&
          Array.isArray(x.highlightIds)
      )
      .map((x: any) => ({
        itemId: String(x.itemId).trim(),
        highlightIds: (x.highlightIds as any[])
          .filter((id: any) => allowedHighlightIds.has(String(id)))
          .slice(0, maxHighlightsPerItem)
          .map((id: any) => String(id))
      }))
      .filter((x: { highlightIds: string[] }) => x.highlightIds.length > 0);
  } catch {
    return [];
  }
}

function mergeSuggestionEntries(
  list: { itemId: string; highlightIds: string[] }[]
): Map<string, string[]> {
  const m = new Map<string, Set<string>>();
  for (const { itemId, highlightIds } of list) {
    const id = String(itemId).trim();
    if (!id) continue;
    let s = m.get(id);
    if (!s) {
      s = new Set();
      m.set(id, s);
    }
    for (const h of highlightIds) {
      if (h) s.add(String(h));
    }
  }
  return new Map([...m.entries()].map(([k, set]) => [k, [...set]]));
}

function suggestionMapToList(m: Map<string, string[]>): { itemId: string; highlightIds: string[] }[] {
  return Array.from(m.entries()).map(([itemId, highlightIds]) => ({ itemId, highlightIds }));
}

function suggestionDualMapToList(
  h: Map<string, string[]>,
  c: Map<string, string[]>
): { itemId: string; highlightIds: string[]; chunkIds: string[] }[] {
  const keys = new Set([...h.keys(), ...c.keys()]);
  return [...keys].map(itemId => ({
    itemId,
    highlightIds: h.get(itemId) ?? [],
    chunkIds: c.get(itemId) ?? []
  }));
}

function mergeIdsIntoMap(m: Map<string, string[]>, itemId: string, ids: string[]): void {
  const cur = m.get(itemId) ?? [];
  const next = [...cur];
  for (const id of ids) {
    if (id && !next.includes(id)) next.push(id);
  }
  if (next.length > 0) m.set(itemId, next);
}

function filterDualEvidenceMaps(
  evMapH: Map<string, string[]>,
  evMapC: Map<string, string[]>,
  allowedH: Set<string>,
  allowedC: Set<string>
): void {
  for (const [k, ids] of [...evMapH.entries()]) {
    const f = ids.filter(id => allowedH.has(id));
    if (f.length) evMapH.set(k, f);
    else evMapH.delete(k);
  }
  for (const [k, ids] of [...evMapC.entries()]) {
    const f = ids.filter(id => allowedC.has(id));
    if (f.length) evMapC.set(k, f);
    else evMapC.delete(k);
  }
}

function observationItemHasEvidence(
  itemId: string,
  evMapH: Map<string, string[]>,
  evMapC: Map<string, string[]>
): boolean {
  return (evMapH.get(itemId)?.length ?? 0) > 0 || (evMapC.get(itemId)?.length ?? 0) > 0;
}

const MIN_THEME_QUOTE_LEN = 15;
const MAX_THEME_QUOTE_LEN = 2000;

function extractQuotedSnippetsFromTheme(theme: {
  name?: string;
  summary?: string;
}): string[] {
  const text = `${theme.name ?? ""}\n${theme.summary ?? ""}`;
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const t = raw.trim();
    if (t.length < MIN_THEME_QUOTE_LEN || t.length > MAX_THEME_QUOTE_LEN) return;
    const key = t.slice(0, 240);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(t);
  };

  let m: RegExpExecArray | null;
  const reAscii = /"([^"\n]{15,2000})"/g;
  while ((m = reAscii.exec(text)) !== null) {
    push(m[1]);
  }
  const reCurly = /\u201c([^\u201d]{15,2000})\u201d/g;
  while ((m = reCurly.exec(text)) !== null) {
    push(m[1]);
  }

  return out;
}

function quotesAreNearDuplicates(a: string, b: string): boolean {
  const normalizeQuote = (q: string) =>
    q
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const na = normalizeQuote(a);
  const nb = normalizeQuote(b);
  if (!na || !nb) return false;
  const ta = new Set(na.split(" ").filter(Boolean));
  const tb = new Set(nb.split(" ").filter(Boolean));
  let common = 0;
  for (const t of ta) {
    if (tb.has(t)) common += 1;
  }
  const minSize = Math.min(ta.size || 1, tb.size || 1);
  return minSize > 0 && common / minSize >= 0.7;
}

/**
 * When the model embeds verbatim transcript quotes inside theme name/summary but did not output
 * highlight IDs, create (or reuse) Highlight rows for those substrings so evidence can resolve.
 */
async function materializeQuotedEvidenceForThemes(params: {
  prisma: PrismaClient;
  projectId: string;
  interviewIds: string[];
  themesMissingEvidence: { id?: string; name?: string; summary?: string }[];
}): Promise<Map<string, string[]>> {
  const { prisma, projectId, interviewIds, themesMissingEvidence } = params;
  const result = new Map<string, string[]>();
  if (themesMissingEvidence.length === 0 || interviewIds.length === 0) return result;

  const interviews = await prisma.interview.findMany({
    where: { id: { in: interviewIds }, projectId },
    include: { transcripts: true }
  });

  for (const theme of themesMissingEvidence) {
    const themeId = typeof theme?.id === "string" ? theme.id : "";
    if (!themeId) continue;

    const snippets = extractQuotedSnippetsFromTheme(theme);
    if (snippets.length === 0) continue;

    quoteLoop: for (const snippet of snippets) {
      for (const inv of interviews) {
        const transcriptText = inv.transcripts[0]?.redactedText ?? "";
        if (!transcriptText.includes(snippet)) continue;

        const exact = await prisma.highlight.findFirst({
          where: { projectId, interviewId: inv.id, quoteText: snippet },
          select: { id: true }
        });
        if (exact) {
          result.set(themeId, [exact.id]);
          break quoteLoop;
        }

        const siblings = await prisma.highlight.findMany({
          where: { interviewId: inv.id },
          select: { id: true, quoteText: true }
        });
        const fuzzy = siblings.find(s => quotesAreNearDuplicates(snippet, s.quoteText));
        if (fuzzy) {
          result.set(themeId, [fuzzy.id]);
          break quoteLoop;
        }

        try {
          const row = await prisma.highlight.create({
            data: {
              projectId,
              interviewId: inv.id,
              quoteText: snippet,
              normalizedText: snippet
            },
            select: { id: true }
          });
          if (isRagEmbeddingConfigured()) {
            try {
              await embedHighlightForRag(prisma, "", row.id);
            } catch (e) {
              console.warn("[synthesis] embed highlight from theme quote failed:", e);
            }
          }
          console.warn(
            "[synthesis] extract-themes: created highlight from verbatim quote in theme text",
            row.id,
            "themeId=",
            themeId
          );
          result.set(themeId, [row.id]);
          break quoteLoop;
        } catch (e) {
          console.warn("[synthesis] create highlight from theme quote failed:", e);
        }
      }
    }
  }

  return result;
}

function mergeHighlightsIntoPool(
  pool: { id: string; quoteText: string }[],
  additions: { id: string; quoteText: string }[]
): { id: string; quoteText: string }[] {
  const byId = new Map(pool.map(h => [h.id, h]));
  for (const h of additions) {
    if (!byId.has(h.id)) byId.set(h.id, h);
  }
  return [...byId.values()];
}

function lexicalHighlightIdsForItem(
  task: string,
  item: any,
  highlights: { id: string; quoteText: string }[],
  maxPerItem: number
): string[] {
  if (!item || typeof item !== "object" || highlights.length === 0) return [];
  const tokens = tokenize(itemText(task, item));
  if (tokens.length === 0) return [];
  const highlightTokens = highlights.map(h => ({
    id: h.id,
    tokens: new Set(tokenize(h.quoteText))
  }));
  return highlightTokens
    .map(h => {
      let overlap = 0;
      for (const t of tokens) {
        if (h.tokens.has(t)) overlap += 1;
      }
      return { id: h.id, score: overlap };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxPerItem)
    .map(x => x.id);
}

async function runEvidenceSelectionSingleTheme(
  openaiClient: unknown | null,
  modelToUse: string,
  theme: { id?: string; name?: string; summary?: string },
  highlights: { id: string; quoteText: string }[]
): Promise<string[]> {
  const allowed = new Set(highlights.map(h => h.id));
  if (allowed.size === 0 || !theme?.id) return [];
  const draft = `itemId: ${theme.id}, name: ${theme.name ?? ""}, summary: ${String(theme.summary ?? "").slice(0, 4000)}`;
  const qCap = 420;
  const evidenceContext = highlights
    .map(
      h =>
        `[${h.id}] "${(h.quoteText ?? "").slice(0, qCap)}${(h.quoteText ?? "").length > qCap ? "…" : ""}"`
    )
    .join("\n");

  const system =
    'You are a UX research analyst. Given ONE theme and a list of highlight quotes, pick 1–3 highlight IDs that best support the theme. Use only listed IDs. Return ONLY valid JSON: { "highlightIds": ["..."] }. Return at least one ID if any quote is even weakly related to the theme; return [] only if every quote is clearly unrelated.';
  const user = `Theme:\n${draft}\n\nHighlights:\n${evidenceContext}`;

  const secondRaw = await runWithLlmTimeout(
    45_000,
    "LLM evidence selection single theme",
    signal =>
      chatCompletionWorkflow({
        openaiClient,
        googleApiKey: resolveGoogleGenerativeLanguageApiKey(),
        model: modelToUse,
        system,
        user,
        maxTokens: 512,
        temperature: 0.15,
        signal
      })
  );
  const secondCleaned = secondRaw.replace(/^```json?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    const secondParsed = JSON.parse(secondCleaned);
    const raw = Array.isArray(secondParsed?.highlightIds) ? secondParsed.highlightIds : [];
    return raw
      .filter((id: any) => allowed.has(String(id)))
      .slice(0, 4)
      .map((id: any) => String(id));
  } catch {
    return [];
  }
}

async function embeddingBestHighlightForTheme(
  prisma: PrismaClient,
  projectId: string,
  theme: any,
  preferIds: string[]
): Promise<string | null> {
  if (!isRagEmbeddingConfigured()) return null;
  const qText = itemText("extract-observations", theme);
  if (!qText.trim()) return null;
  const qVec = await embedQueryForRag("", qText);
  if (!qVec || qVec.length !== RESEARCH_EMBEDDING_DIMENSION) return null;
  try {
    const rows = await searchSimilarEmbeddings(prisma, {
      projectId,
      queryVector: qVec,
      limit: 32,
      sourceTypes: ["highlight"]
    });
    const prefer = new Set(preferIds);
    for (const r of rows) {
      if (r.sourceType === "highlight" && prefer.size > 0 && prefer.has(r.sourceId)) {
        return r.sourceId;
      }
    }
    for (const r of rows) {
      if (r.sourceType === "highlight") return r.sourceId;
    }
  } catch (e) {
    console.warn("[synthesis] embeddingBestHighlightForTheme failed:", e);
  }
  return null;
}

/**
 * Until every theme has ≥1 highlight, widen pools, re-run per-theme LLM, lexical + embedding
 * fallbacks, optional highlight-extraction reruns (even when some highlights already exist),
 * materialize verbatim quotes from theme text into Highlight rows when they match transcripts,
 * then drop themes with no evidence. Guarantees ≥1 theme when any highlight exists in scope (rescue theme).
 */
async function ensureExtractThemesEvidenceBacked(params: {
  prisma: PrismaClient;
  openaiClient: unknown;
  modelToUse: string;
  projectId: string;
  interviewIds: string[];
  parsed: any;
  evidenceSuggestions: { itemId: string; highlightIds: string[] }[];
  baselineHighlights: { id: string; quoteText: string }[];
  rerunHighlightExtraction?: (interviewId: string) => Promise<void>;
}): Promise<{ itemId: string; highlightIds: string[] }[]> {
  const {
    prisma,
    openaiClient,
    modelToUse,
    projectId,
    interviewIds,
    parsed,
    baselineHighlights,
    rerunHighlightExtraction
  } = params;

  let evMap = mergeSuggestionEntries(params.evidenceSuggestions);
  const themes: any[] = Array.isArray(parsed.observations)
    ? [...parsed.observations]
    : Array.isArray(parsed.themes)
      ? [...parsed.themes]
      : [];
  if (themes.length === 0) {
    parsed.observations = [];
    parsed.themes = [];
    return [];
  }

  const interviewWhere =
    interviewIds.length > 0
      ? ({ projectId, interviewId: { in: interviewIds } } as const)
      : ({ projectId } as const);

  const loadInterviewHighlights = () =>
    prisma.highlight.findMany({
      where: interviewWhere,
      select: { id: true, quoteText: true }
    });

  const loadProjectWide = () =>
    prisma.highlight.findMany({
      where: { projectId },
      take: 200,
      orderBy: { createdAt: "desc" },
      select: { id: true, quoteText: true }
    });

  const maxRounds = 6;
  let highlightRetries = 0;
  /** Allow extra passes: empty pool, mid-loop refresh, late refresh when evidence still missing. */
  const highlightRetryMax = 3;

  for (let round = 0; round < maxRounds; round++) {
    const missing = themes.filter(
      t => typeof t?.id === "string" && (evMap.get(t.id)?.length ?? 0) === 0
    );
    if (missing.length === 0) break;

    let pool: { id: string; quoteText: string }[];
    if (round === 0) {
      pool = baselineHighlights;
    } else if (round === 1) {
      pool = await loadInterviewHighlights();
    } else {
      pool = await loadProjectWide();
    }

    const shouldRerunHighlightExtraction =
      interviewIds.length > 0 &&
      highlightRetries < highlightRetryMax &&
      !!rerunHighlightExtraction &&
      missing.length > 0 &&
      (pool.length === 0 ||
        round === 2 ||
        (round === 4 && missing.length > 0));

    if (shouldRerunHighlightExtraction) {
      highlightRetries += 1;
      console.warn(
        "[synthesis] extract-themes: re-running highlight extraction on selected interviews",
        JSON.stringify({
          interviewIds,
          round,
          poolSize: pool.length,
          missingThemes: missing.length
        })
      );
      for (const iid of interviewIds) {
        try {
          await rerunHighlightExtraction(iid);
        } catch (e) {
          console.warn("[synthesis] highlight re-extraction failed", iid, e);
        }
      }
      pool = await loadInterviewHighlights();
      if (pool.length === 0) pool = await loadProjectWide();
    }

    let stillMissingThisRound = themes.filter(
      t => typeof t?.id === "string" && (evMap.get(t.id)?.length ?? 0) === 0
    );

    // Verbatim quotes pasted into theme copy → real Highlight rows (then same-round matching can use IDs).
    if (stillMissingThisRound.length > 0 && interviewIds.length > 0 && round <= 2) {
      const mat = await materializeQuotedEvidenceForThemes({
        prisma,
        projectId,
        interviewIds,
        themesMissingEvidence: stillMissingThisRound
      });
      const newIds = new Set<string>();
      for (const [tid, ids] of mat) {
        const cur = evMap.get(tid) ?? [];
        evMap.set(tid, [...new Set([...cur, ...ids])]);
        for (const id of ids) newIds.add(id);
      }
      if (newIds.size > 0) {
        const rows = await prisma.highlight.findMany({
          where: { projectId, id: { in: [...newIds] } },
          select: { id: true, quoteText: true }
        });
        pool = mergeHighlightsIntoPool(pool, rows);
      }
    }

    stillMissingThisRound = themes.filter(
      t => typeof t?.id === "string" && (evMap.get(t.id)?.length ?? 0) === 0
    );

    if (pool.length === 0) break;

    if (round >= 2 && isRagEmbeddingConfigured()) {
      const extraIds = new Set(pool.map(h => h.id));
      for (const theme of stillMissingThisRound) {
        const qVec = await embedQueryForRag("", itemText("extract-observations", theme).slice(0, 8000));
        if (!qVec || qVec.length !== RESEARCH_EMBEDDING_DIMENSION) continue;
        try {
          const rows = await searchSimilarEmbeddings(prisma, {
            projectId,
            queryVector: qVec,
            limit: 50,
            sourceTypes: ["highlight"]
          });
          for (const r of rows) {
            if (r.sourceType === "highlight") extraIds.add(r.sourceId);
          }
        } catch (e) {
          console.warn("[synthesis] per-theme embedding widen failed:", e);
        }
      }
      if (extraIds.size > pool.length) {
        pool = await prisma.highlight.findMany({
          where: { projectId, id: { in: Array.from(extraIds) } },
          select: { id: true, quoteText: true }
        });
      }
    }

    for (const theme of stillMissingThisRound) {
      const picked = await runEvidenceSelectionSingleTheme(openaiClient, modelToUse, theme, pool);
      if (picked.length > 0) {
        const cur = evMap.get(theme.id) ?? [];
        evMap.set(theme.id, [...new Set([...cur, ...picked])]);
      }
    }

    for (const theme of themes) {
      if (typeof theme?.id !== "string" || (evMap.get(theme.id)?.length ?? 0) > 0) continue;
      const lex = lexicalHighlightIdsForItem("extract-observations", theme, pool, 3);
      if (lex.length > 0) evMap.set(theme.id, lex);
    }

    for (const theme of themes) {
      if (typeof theme?.id !== "string" || (evMap.get(theme.id)?.length ?? 0) > 0) continue;
      const hid = await embeddingBestHighlightForTheme(
        prisma,
        projectId,
        theme,
        pool.map(h => h.id)
      );
      if (hid) evMap.set(theme.id, [hid]);
    }
  }

  const lastChanceMissing = themes.filter(
    t => typeof t?.id === "string" && (evMap.get(t.id)?.length ?? 0) === 0
  );
  if (lastChanceMissing.length > 0 && interviewIds.length > 0) {
    const mat = await materializeQuotedEvidenceForThemes({
      prisma,
      projectId,
      interviewIds,
      themesMissingEvidence: lastChanceMissing
    });
    for (const [tid, ids] of mat) {
      const cur = evMap.get(tid) ?? [];
      evMap.set(tid, [...new Set([...cur, ...ids])]);
    }
  }

  let kept = themes.filter(
    t => typeof t?.id === "string" && (evMap.get(t.id)?.length ?? 0) > 0
  );

  if (kept.length === 0) {
    let pool = await loadInterviewHighlights();
    if (pool.length === 0) pool = await loadProjectWide();
    if (pool.length > 0) {
      const h = pool[0];
      kept = [
        {
          id: "theme_rescue_0",
          name: "Key themes in participant quotes",
          summary:
            "Anchor theme generated so at least one evidence-backed theme is available; edit name/summary after save if needed."
        }
      ];
      evMap = new Map([["theme_rescue_0", [h.id]]]);
      console.warn("[synthesis] extract-themes: applied rescue theme with highlight", h.id);
    }
  }

  parsed.observations = kept;
  parsed.themes = kept;
  const nextMap = new Map<string, string[]>();
  for (const t of kept) {
    const ids = evMap.get(t.id);
    if (ids && ids.length > 0) nextMap.set(t.id, ids);
  }
  return suggestionMapToList(nextMap);
}

/**
 * Pro workflow extract-observations: drop items with no highlight/chunk evidence after optional
 * theme-focused highlight extraction, materialized quotes, LLM pick, and lexical fallback.
 * When `scopeChunkIds` is set (session → chunk evidence), skips transcript-derived highlight
 * materialization so observations stay tied to analysis chunks.
 */
export async function ensureWorkflowObservationsEvidence(params: {
  prisma: PrismaClient;
  openaiClient: unknown | null;
  modelToUse: string;
  projectId: string;
  interviewIds: string[];
  /** AnalysisChunk ids merged into the LLM evidence payload (sessions workflow). */
  scopeChunkIds?: string[];
  parsed: Record<string, unknown>;
  extractHighlightsForThemeFocus?: (
    interviewId: string,
    themesFocusText: string
  ) => Promise<void>;
}): Promise<void> {
  const {
    prisma,
    openaiClient,
    modelToUse,
    projectId,
    interviewIds,
    scopeChunkIds: scopeChunkIdsParam,
    parsed,
    extractHighlightsForThemeFocus
  } = params;

  const scopeChunkIds = scopeChunkIdsParam ?? [];
  const scopeChunkIdSet = new Set(scopeChunkIds);
  const sessionChunkEvidenceWired = scopeChunkIds.length > 0;

  const themes: any[] = Array.isArray(parsed.observations)
    ? [...parsed.observations]
    : Array.isArray(parsed.themes)
      ? [...parsed.themes]
      : [];
  if (themes.length === 0) {
    parsed.observations = [];
    parsed.themes = [];
    parsed.evidenceSuggestions = [];
    return;
  }

  const evMapH = new Map<string, string[]>();
  const evMapC = new Map<string, string[]>();

  const ingestRawIds = (
    itemId: string,
    highlightLike: unknown[],
    chunkLike: unknown[]
  ) => {
    for (const x of highlightLike) {
      if (typeof x !== "string") continue;
      const id = x.trim();
      if (!id) continue;
      if (scopeChunkIdSet.has(id)) mergeIdsIntoMap(evMapC, itemId, [id]);
      else mergeIdsIntoMap(evMapH, itemId, [id]);
    }
    for (const x of chunkLike) {
      if (typeof x !== "string") continue;
      const id = x.trim();
      if (id) mergeIdsIntoMap(evMapC, itemId, [id]);
    }
  };

  const rawSug = Array.isArray(parsed.evidenceSuggestions)
    ? parsed.evidenceSuggestions
    : [];
  for (const row of rawSug) {
    if (!row || typeof row !== "object") continue;
    const r = row as { itemId?: unknown; highlightIds?: unknown; chunkIds?: unknown };
    const itemId = String(r.itemId ?? "").trim();
    if (!itemId) continue;
    const hl = Array.isArray(r.highlightIds)
      ? (r.highlightIds as unknown[]).filter((x): x is string => typeof x === "string")
      : [];
    const ch = Array.isArray(r.chunkIds)
      ? (r.chunkIds as unknown[]).filter((x): x is string => typeof x === "string")
      : [];
    ingestRawIds(itemId, hl, ch);
  }

  for (const t of themes) {
    const tid = typeof t?.id === "string" ? t.id.trim() : "";
    if (!tid) continue;
    const hl = Array.isArray(t.highlightIds)
      ? (t.highlightIds as unknown[]).filter((x): x is string => typeof x === "string")
      : [];
    const ch = Array.isArray(t.chunkIds)
      ? (t.chunkIds as unknown[]).filter((x): x is string => typeof x === "string")
      : [];
    ingestRawIds(tid, hl, ch);
  }

  async function loadHighlightPool(): Promise<{ id: string; quoteText: string }[]> {
    if (interviewIds.length > 0) {
      return prisma.highlight.findMany({
        where: { projectId, interviewId: { in: interviewIds } },
        select: { id: true, quoteText: true },
        take: 500,
        orderBy: { createdAt: "desc" }
      });
    }
    return prisma.highlight.findMany({
      where: { projectId },
      select: { id: true, quoteText: true },
      take: 400,
      orderBy: { createdAt: "desc" }
    });
  }

  let highlightPool = await loadHighlightPool();
  const chunkPoolRows: { id: string; quoteText: string }[] =
    scopeChunkIds.length > 0
      ? (
          await prisma.analysisChunk.findMany({
            where: { projectId, id: { in: scopeChunkIds } },
            select: { id: true, text: true }
          })
        ).map(r => ({
          id: r.id,
          quoteText: (r.text ?? "").slice(0, 4000)
        }))
      : [];

  filterDualEvidenceMaps(
    evMapH,
    evMapC,
    new Set(highlightPool.map(h => h.id)),
    new Set(chunkPoolRows.map(c => c.id))
  );

  let missing = themes.filter(
    t => typeof t?.id === "string" && !observationItemHasEvidence(t.id, evMapH, evMapC)
  );

  if (
    !sessionChunkEvidenceWired &&
    missing.length > 0 &&
    interviewIds.length > 0 &&
    extractHighlightsForThemeFocus
  ) {
    for (const theme of missing) {
      const tid = typeof theme?.id === "string" ? theme.id : "";
      if (!tid) continue;
      const focus = [
        typeof theme.name === "string" ? theme.name : "",
        typeof theme.summary === "string" ? theme.summary : ""
      ]
        .join(" ")
        .trim()
        .slice(0, 4000);
      if (!focus) continue;
      console.warn(
        "[workflow] theme-focused highlight extraction",
        JSON.stringify({ themeId: tid, focusPreview: focus.slice(0, 100) })
      );
      for (const iid of interviewIds) {
        try {
          await extractHighlightsForThemeFocus(iid, focus);
        } catch (e) {
          console.warn("[workflow] theme-focused extraction failed", iid, e);
        }
      }
    }
    const afterPool = await loadHighlightPool();
    highlightPool = mergeHighlightsIntoPool(highlightPool, afterPool);
    filterDualEvidenceMaps(
      evMapH,
      evMapC,
      new Set(highlightPool.map(h => h.id)),
      new Set(chunkPoolRows.map(c => c.id))
    );
  }

  missing = themes.filter(
    t => typeof t?.id === "string" && !observationItemHasEvidence(t.id, evMapH, evMapC)
  );

  if (
    !sessionChunkEvidenceWired &&
    missing.length > 0 &&
    interviewIds.length > 0 &&
    isRagEmbeddingConfigured()
  ) {
    const mat = await materializeQuotedEvidenceForThemes({
      prisma,
      projectId,
      interviewIds,
      themesMissingEvidence: missing
    });
    const newIds = new Set<string>();
    for (const ids of mat.values()) {
      for (const id of ids) newIds.add(id);
    }
    for (const [tid, ids] of mat) {
      mergeIdsIntoMap(evMapH, tid, ids);
    }
    if (newIds.size > 0) {
      const rows = await prisma.highlight.findMany({
        where: { projectId, id: { in: [...newIds] } },
        select: { id: true, quoteText: true }
      });
      highlightPool = mergeHighlightsIntoPool(highlightPool, rows);
    }
  }

  filterDualEvidenceMaps(
    evMapH,
    evMapC,
    new Set(highlightPool.map(h => h.id)),
    new Set(chunkPoolRows.map(c => c.id))
  );

  missing = themes.filter(
    t => typeof t?.id === "string" && !observationItemHasEvidence(t.id, evMapH, evMapC)
  );

  if (
    missing.length > 0 &&
    highlightPool.length > 0 &&
    isWorkflowLlmConfigured(
      openaiClient,
      resolveGoogleGenerativeLanguageApiKey(),
      modelToUse
    )
  ) {
    for (const theme of missing) {
      if (typeof theme?.id !== "string") continue;
      const picked = await runEvidenceSelectionSingleTheme(
        openaiClient,
        modelToUse,
        theme,
        highlightPool
      );
      if (picked.length > 0) mergeIdsIntoMap(evMapH, theme.id, picked);
    }
    filterDualEvidenceMaps(
      evMapH,
      evMapC,
      new Set(highlightPool.map(h => h.id)),
      new Set(chunkPoolRows.map(c => c.id))
    );
  }

  missing = themes.filter(
    t => typeof t?.id === "string" && !observationItemHasEvidence(t.id, evMapH, evMapC)
  );

  if (
    missing.length > 0 &&
    chunkPoolRows.length > 0 &&
    isWorkflowLlmConfigured(
      openaiClient,
      resolveGoogleGenerativeLanguageApiKey(),
      modelToUse
    )
  ) {
    for (const theme of missing) {
      if (typeof theme?.id !== "string") continue;
      const picked = await runEvidenceSelectionSingleTheme(
        openaiClient,
        modelToUse,
        theme,
        chunkPoolRows
      );
      if (picked.length > 0) mergeIdsIntoMap(evMapC, theme.id, picked);
    }
    filterDualEvidenceMaps(
      evMapH,
      evMapC,
      new Set(highlightPool.map(h => h.id)),
      new Set(chunkPoolRows.map(c => c.id))
    );
  }

  missing = themes.filter(
    t => typeof t?.id === "string" && !observationItemHasEvidence(t.id, evMapH, evMapC)
  );

  for (const theme of missing) {
    if (typeof theme?.id !== "string") continue;
    const lex = lexicalHighlightIdsForItem(
      "extract-observations",
      theme,
      highlightPool,
      3
    );
    if (lex.length > 0) mergeIdsIntoMap(evMapH, theme.id, lex);
  }

  filterDualEvidenceMaps(
    evMapH,
    evMapC,
    new Set(highlightPool.map(h => h.id)),
    new Set(chunkPoolRows.map(c => c.id))
  );

  missing = themes.filter(
    t => typeof t?.id === "string" && !observationItemHasEvidence(t.id, evMapH, evMapC)
  );

  for (const theme of missing) {
    if (typeof theme?.id !== "string") continue;
    const lex = lexicalHighlightIdsForItem(
      "extract-observations",
      theme,
      chunkPoolRows,
      3
    );
    if (lex.length > 0) mergeIdsIntoMap(evMapC, theme.id, lex);
  }

  filterDualEvidenceMaps(
    evMapH,
    evMapC,
    new Set(highlightPool.map(h => h.id)),
    new Set(chunkPoolRows.map(c => c.id))
  );

  let kept = themes.filter(
    t =>
      typeof t?.id === "string" && observationItemHasEvidence(t.id, evMapH, evMapC)
  );

  if (sessionChunkEvidenceWired) {
    kept = kept.filter(
      t =>
        typeof t?.id === "string" && (evMapC.get(t.id)?.length ?? 0) > 0
    );
  }

  for (const t of kept) {
    const tid = t.id as string;
    const hs = evMapH.get(tid);
    const cs = evMapC.get(tid);
    if (hs?.length) t.highlightIds = hs;
    if (cs?.length) t.chunkIds = cs;
  }

  parsed.observations = kept;
  parsed.themes = kept;
  const keptIds = new Set(
    kept.map(t => (typeof t?.id === "string" ? t.id : "")).filter(Boolean)
  );
  parsed.evidenceSuggestions = suggestionDualMapToList(evMapH, evMapC).filter(
    row =>
      keptIds.has(row.itemId) &&
      ((row.highlightIds?.length ?? 0) > 0 || (row.chunkIds?.length ?? 0) > 0)
  );
}

/** @deprecated alias */
export const ensureWorkflowThemesEvidence = ensureWorkflowObservationsEvidence;

/**
 * Synthesis worker: loads inputs, optionally runs interview analysis, builds RAG-backed context,
 * calls Groq for the task, then runs a second pass to attach highlight evidence IDs.
 *
 * Flow summary:
 * 1. Resolve interviews/highlights/themes/insights from job inputs (DB filter by IDs).
 * 2. Refresh embeddings for selected highlights and interviews (Groq embeddings + pgvector upsert).
 * 3. Embed a natural-language query (task + user instructions + project name) and retrieve top-k
 *    similar highlights and transcript chunks from `ResearchEmbedding` (cosine via `<=>`).
 * 4. Merge retrieved highlights with explicitly selected highlights; transcript excerpts are added as text context.
 * 5. First LLM call: role profile + task instruction + merged context.
 * 6. For JSON tasks, parse output; on failure retry once. Assign stable `id` fields when missing.
 * 7. Second LLM call: map draft items to `highlightIds` constrained to the merged highlight set; retry with a
 *    larger candidate pool if coverage is low (bounded).
 */
export async function runSynthesisWorkerJob(
  prisma: PrismaClient,
  openaiClient: unknown | null,
  defaultLlmModel: string,
  synthesisJobId: string,
  analyzeInterview: (interviewId: string) => Promise<void>,
  rerunHighlightExtraction?: (interviewId: string) => Promise<void>,
  analyzeInterviewForThemeFocus?: (
    interviewId: string,
    themesFocusText: string
  ) => Promise<void>
): Promise<void> {
  const synthesisJob = await prisma.synthesisJob.findUnique({
    where: { id: synthesisJobId },
    include: {
      project: true,
      roleProfile: true
    }
  });

  if (!synthesisJob) {
    console.warn("SynthesisJob not found for job", synthesisJobId);
    return;
  }

  const wf = synthesisJob.workflow;
  if (wf != null && typeof wf === "object" && !Array.isArray(wf)) {
    await runWorkflowSynthesisJob(
      prisma,
      openaiClient,
      defaultLlmModel,
      synthesisJob as LoadedSynthesisJob,
      analyzeInterview,
      rerunHighlightExtraction,
      analyzeInterviewForThemeFocus
    );
    return;
  }

  await runLegacySynthesisWorkerJob(
    prisma,
    openaiClient,
    defaultLlmModel,
    synthesisJob as LoadedSynthesisJob,
    analyzeInterview,
    rerunHighlightExtraction
  );
}

async function runLegacySynthesisWorkerJob(
  prisma: PrismaClient,
  openaiClient: unknown | null,
  defaultLlmModel: string,
  synthesisJob: LoadedSynthesisJob,
  analyzeInterview: (interviewId: string) => Promise<void>,
  rerunHighlightExtraction?: (interviewId: string) => Promise<void>
): Promise<void> {
  const inputs = Array.isArray(synthesisJob.inputs) ? synthesisJob.inputs : [];
  const interviewIds: string[] = [];
  const highlightIds: string[] = [];
  /** Taxonomy Theme catalog row ids (project-scoped tags). */
  const themeCatalogIds: string[] = [];
  /** Saved Observation row ids (atomic findings). */
  const observationIds: string[] = [];
  const surveyInstanceIds: string[] = [];

  for (const input of inputs as any[]) {
    if (!input || typeof input !== "object") continue;
    if (input.entityType === "interview" && Array.isArray(input.entityIds)) {
      interviewIds.push(...input.entityIds);
    }
    if (input.entityType === "highlight" && Array.isArray(input.entityIds)) {
      highlightIds.push(...input.entityIds);
    }
    if (input.entityType === "theme" && Array.isArray(input.entityIds)) {
      themeCatalogIds.push(...input.entityIds);
    }
    if (input.entityType === "observation" && Array.isArray(input.entityIds)) {
      observationIds.push(...input.entityIds);
    }
    if (input.entityType === "surveyInstance" && Array.isArray(input.entityIds)) {
      surveyInstanceIds.push(...input.entityIds);
    }
  }

  const userInstructions = extractUserInstructions(inputs, synthesisJob.rawOutput);

  const task =
    synthesisJob.task === "extract-themes"
      ? "extract-observations"
      : synthesisJob.task;

  if (task === "generate-insights") {
    await prisma.synthesisJob.update({
      where: { id: synthesisJob.id },
      data: {
        status: "failed",
        statusDetail: "generate-insights has been removed; use extract-observations"
      }
    });
    return;
  }

  if (interviewIds.length > 0) {
    console.log(
      "Synthesis worker: ensuring interview analysis has run",
      "synthesisJobId=",
      synthesisJob.id,
      "interviewIds=",
      JSON.stringify(interviewIds)
    );
    for (const interviewId of interviewIds) {
      try {
        await analyzeInterview(interviewId);
      } catch (err) {
        console.error("Synthesis worker: interview analysis failed for", interviewId, err);
      }
    }
  }

  const [interviews, highlightsInitial, themeCatalogContext, observationsContext, surveyInstances] =
    await Promise.all([
      interviewIds.length
        ? prisma.interview.findMany({
            where: { id: { in: interviewIds } },
            include: { transcripts: true }
          })
        : Promise.resolve([]),
      highlightIds.length > 0 || interviewIds.length > 0
        ? prisma.highlight.findMany({
            where: {
              projectId: synthesisJob.projectId,
              OR: [
                ...(highlightIds.length > 0 ? [{ id: { in: highlightIds } }] : []),
                ...(interviewIds.length > 0 ? [{ interviewId: { in: interviewIds } }] : [])
              ]
            }
          })
        : Promise.resolve([]),
      themeCatalogIds.length
        ? prisma.theme.findMany({
            where: {
              projectId: synthesisJob.projectId,
              id: { in: themeCatalogIds }
            }
          })
        : Promise.resolve([]),
      observationIds.length
        ? prisma.observation.findMany({
            where: { id: { in: observationIds } }
          })
        : Promise.resolve([]),
      surveyInstanceIds.length
        ? prisma.surveyInstance.findMany({
            where: { projectId: synthesisJob.projectId, id: { in: surveyInstanceIds } },
            include: { template: { select: { id: true, name: true } } }
          })
        : Promise.resolve([])
    ]);

  try {
    await Promise.all([
      ...interviewIds.map(id => embedInterviewForRag(prisma, "", id)),
      ...highlightsInitial.map(h => embedHighlightForRag(prisma, "", h.id))
    ]);
  } catch (e) {
    console.warn("[synthesis] embedding refresh failed (continuing without full RAG):", e);
  }

  let ragHighlightIds = new Set<string>(highlightsInitial.map(h => h.id));
  const ragTranscriptSnippets: string[] = [];
  const ragEmbeddingSources: { sourceType: string; sourceId: string }[] = [];

  if (isRagEmbeddingConfigured()) {
    const queryText = [
      synthesisJob.project?.name ?? "",
      `Task: ${task}`,
      userInstructions,
      taskInstructionFor(task).slice(0, 2000)
    ].join("\n");

    const qVec = await embedQueryForRag("", queryText);
    if (qVec && qVec.length === RESEARCH_EMBEDDING_DIMENSION) {
      try {
        const kHigh = 40;
        const kTxt = 40;
        const [hlRows, segRows] = await Promise.all([
          searchSimilarEmbeddings(prisma, {
            projectId: synthesisJob.projectId,
            queryVector: qVec,
            limit: kHigh,
            sourceTypes: ["highlight"]
          }),
          searchSimilarEmbeddings(prisma, {
            projectId: synthesisJob.projectId,
            queryVector: qVec,
            limit: kTxt,
            sourceTypes: ["transcript_segment", "transcript_window"]
          })
        ]);
        for (const r of hlRows) {
          if (r.sourceType === "highlight") ragHighlightIds.add(r.sourceId);
          ragEmbeddingSources.push({ sourceType: r.sourceType, sourceId: r.sourceId });
        }
        for (const r of segRows) {
          ragEmbeddingSources.push({ sourceType: r.sourceType, sourceId: r.sourceId });
          if (r.content?.trim()) {
            ragTranscriptSnippets.push(`[${r.sourceType} ${r.sourceId}]\n${r.content.trim()}`);
          }
        }
      } catch (e) {
        console.warn("[synthesis] vector search failed:", e);
      }
    }
  }

  const highlights = await prisma.highlight.findMany({
    where: {
      projectId: synthesisJob.projectId,
      id: { in: Array.from(ragHighlightIds) }
    }
  });

  const inputChunkIds = await findChunkIdsForHighlights(
    prisma,
    synthesisJob.projectId,
    Array.from(ragHighlightIds)
  );
  const evidenceTrace = {
    inputHighlightIds: [...ragHighlightIds].sort(),
    inputChunkIds,
    embeddingSourceIds: ragEmbeddingSources
  };

  let promptContext = "";
  if (userInstructions) {
    promptContext += `\n\n=== User instructions for this run ===\n${userInstructions}\n`;
  }

  if (interviews.length > 0) {
    promptContext += "\n\n=== Interviews (selected) ===\n";
    for (const interview of interviews) {
      const transcript = interview.transcripts[0];
      if (!transcript) continue;
      promptContext += `\n[Interview ${interview.id}]\n${transcript.redactedText.slice(0, 8000)}\n`;
    }
  }

  if (ragTranscriptSnippets.length > 0) {
    promptContext += "\n\n=== Retrieved transcript excerpts (RAG) ===\n";
    promptContext += ragTranscriptSnippets.join("\n\n").slice(0, 12000);
    promptContext += "\n";
  }

  if (highlights.length > 0) {
    promptContext += "\n\n=== Highlights (selected + retrieved) ===\n";
    for (const highlight of highlights) {
      promptContext += `\n[Highlight ${highlight.id}]\n"${highlight.quoteText}"\n`;
    }
  }

  if (themeCatalogContext.length > 0) {
    promptContext +=
      "\n\n=== Theme catalog (taxonomy) — use these ids in each observation's themeIds array ===\n";
    for (const t of themeCatalogContext) {
      promptContext += `\n- ${t.name} [${t.id}] (${t.status})\n`;
    }
  }

  if (observationsContext.length > 0) {
    promptContext += "\n\n=== Existing observations ===\n";
    for (const o of observationsContext) {
      promptContext += `\n- ${o.name}: ${o.summary ?? ""}\n`;
    }
  }
  if (surveyInstances.length > 0) {
    promptContext += "\n\n=== Survey responses ===\n";
    for (const s of surveyInstances) {
      promptContext += `\n## ${s.name}${s.template?.name ? ` (${s.template.name})` : ""}\n`;
      promptContext += `${JSON.stringify(s.responses.slice(0, 30)).slice(0, 6000)}\n`;
    }
  }

  const rolePrompt =
    synthesisJob.roleProfile?.prompt ??
    "You are a UX research analyst synthesizing findings across interviews, highlights, and observations.";

  const taskInstruction = taskInstructionFor(task);

  let userPromptContent = promptContext;

  if (isRagEmbeddingConfigured()) {
    try {
      const qText = [
        synthesisJob.project?.name ?? "",
        `Task: ${task}`,
        userInstructions,
        taskInstruction
      ].join("\n");
      const [qv] = await embedTextsForRag([qText.slice(0, 8000)]);
      if (qv?.length) {
        const rows = await searchUnifiedProjectRetrieval(prisma, {
          projectId: synthesisJob.projectId,
          queryVector: normalizeEmbeddingForStorage(qv),
          queryText: qText,
          limit: 10,
          perChannel: 12
        });
        const block = formatUnifiedRetrievalForPrompt(rows, { maxTotalChars: 6000 });
        if (block.trim()) {
          userPromptContent = `=== Postgres retrieval (local RAG) ===\n${block}\n\n${promptContext}`;
        }
      }
    } catch (e) {
      console.warn("[synthesis] unified retrieval prefix failed", e);
    }
  }

  let openVikingTrace: OpenVikingSynthesisTrace | null = null;
  if (isOpenVikingEnabled() && isOpenVikingSupplementalEnabled()) {
    const qText = [
      synthesisJob.project?.name ?? "",
      `Task: ${task}`,
      userInstructions,
      taskInstruction
    ].join("\n");
    const aug = await augmentPromptWithOpenViking({
      projectId: synthesisJob.projectId,
      jobId: synthesisJob.id,
      queryText: qText,
      promptContext,
      rolePrompt,
      taskInstruction
    });
    openVikingTrace = aug.trace;
    if (aug.prefix.trim()) {
      userPromptContent = `${aug.prefix}\n\n${userPromptContent}`;
    }
  }

  if (!openaiClient) {
    const stubRaw = `Stub synthesis (no LLM configured — set LM_SERVER_BASE_URL and LM_SERVER_API_KEY).\n\nRole: ${synthesisJob.roleProfile?.name ?? "ux-researcher"}\nTask: ${task}\n\nContext:\n${promptContext.slice(0, 4000)}`;
    await prisma.synthesisJob.update({
      where: { id: synthesisJob.id },
      data: {
        rawOutput: stubRaw,
        status: "completed",
        statusDetail: "stub-no-llm-api-key"
      }
    });
    await persistSynthesisDocument(prisma, synthesisJob, stubRaw, null);
    return;
  }

  const modelToUse = synthesisJob.model || defaultLlmModel;
  const jsonTasks = new Set([
    "extract-observations",
    "extract-themes",
    "create-roadmap-recommendations",
    "create-recommendations",
    "create-roadmap-items",
    "ux-research-report"
  ]);

  try {
    let raw = "";
    let parsed: any = null;

    const doCall = async (jsonMode: boolean) => {
      const resp = await runWithLlmTimeout(
        workflowLlmTimeoutMs(),
        "synthesis completion",
        signal =>
          completeWorkerOpenAiChat(openaiClient, {
            model: modelToUse,
            system: `${rolePrompt}\n\nYour task: ${taskInstruction}`,
            user: userPromptContent.slice(0, 30000),
            maxTokens: task === "ux-research-report" ? 4096 : 2048,
            temperature: 0.3,
            signal,
            jobType: "synthesis",
            step: `task_${task}`,
            ...(jsonMode ? { responseFormatJsonObject: true } : {})
          })
      );
      return resp.content ?? "";
    };

    const doCallWithJsonFallback = async () => {
      if (!jsonTasks.has(task)) {
        return doCall(false);
      }
      try {
        return await doCall(true);
      } catch (e) {
        console.warn(
          "[synthesis] json_object response_format failed, retrying without:",
          e instanceof Error ? e.message : String(e)
        );
        return doCall(false);
      }
    };

    raw = await doCallWithJsonFallback();
    if (jsonTasks.has(task)) {
      parsed = parseSynthesisModelJson(raw);
      if (!parsed) {
        console.warn("[synthesis] JSON parse failed, retrying once");
        raw = await doCallWithJsonFallback();
        parsed = parseSynthesisModelJson(raw);
      }
    }

    let outputData: any = parsed ?? raw;
    if (jsonTasks.has(task) && parsed && typeof parsed === "object") {
      assignStableIds(task, parsed);
      if (task === "extract-observations") {
        dedupeOverlappingThemes(parsed);
      }
      outputData = parsed;

      const draftContext = buildDraftEvidenceContext(task, parsed);
      const needsEvidence =
        task === "ux-research-report" ||
        collectCandidateItems(task, parsed).length > 0;

      const canAttachEvidence =
        highlights.length > 0 ||
        (task === "extract-observations" && interviewIds.length > 0);

      // Never ship extract-observations without running evidence attachment (empty list instead).
      if (task === "extract-observations" && needsEvidence && !canAttachEvidence) {
        parsed.observations = [];
        parsed.themes = [];
        const normalizedSourcesEarly = normalizeOpenVikingSources(openVikingTrace?.find);
        const outputEarly = attachOpenVikingTrace(
          {
            ...parsed,
            observations: [],
            themes: [],
            evidenceSuggestions: [],
            normalizedSources: normalizedSourcesEarly,
            evidenceTrace
          },
          openVikingTrace
        );
        await prisma.synthesisJob.update({
          where: { id: synthesisJob.id },
          data: {
            rawOutput: raw,
            outputData: outputEarly,
            status: "completed",
            completedAt: new Date(),
            statusDetail: "extract-themes-no-interviews-or-highlights-for-evidence"
          }
        });
        await persistSynthesisDocument(prisma, synthesisJob, raw, outputEarly);
        return;
      }

      if (needsEvidence && canAttachEvidence && draftContext.trim()) {
        const label =
          task === "ux-research-report"
            ? "UX research artifacts (personas, journey, usability tasks, recommendations, research plan)"
            : task === "extract-observations"
              ? "observations"
              : task === "create-roadmap-items"
                ? "roadmap items"
                : "recommendations";

        let evidenceSuggestions = await runEvidenceSelection({
          openaiClient,
          modelToUse,
          draftContext,
          highlights,
          label
        });

        let { expected, covered } = countEvidenceCoverage(task, parsed, evidenceSuggestions);
        if (expected > 0 && covered < expected * 0.5 && isRagEmbeddingConfigured()) {
          const qVec = await embedQueryForRag(
            "",
            `${userInstructions}\n${draftContext}`.slice(0, 8000)
          );
          if (qVec && qVec.length === RESEARCH_EMBEDDING_DIMENSION) {
            try {
              const more = await searchSimilarEmbeddings(prisma, {
                projectId: synthesisJob.projectId,
                queryVector: qVec,
                limit: 80,
                sourceTypes: ["highlight"]
              });
              const extraIds = new Set<string>();
              for (const r of more) extraIds.add(r.sourceId);
              const mergedIds = new Set([...highlights.map(h => h.id), ...extraIds]);
              const wider = await prisma.highlight.findMany({
                where: {
                  projectId: synthesisJob.projectId,
                  id: { in: Array.from(mergedIds) }
                }
              });
              if (wider.length > highlights.length) {
                evidenceSuggestions = await runEvidenceSelection({
                  openaiClient,
                  modelToUse,
                  draftContext,
                  highlights: wider,
                  label
                });
              }
            } catch (e) {
              console.warn("[synthesis] evidence retry (wider pool) failed:", e);
            }
          }
        }
        evidenceSuggestions = fallbackEvidenceSuggestions(
          task,
          parsed,
          highlights.map(h => ({ id: h.id, quoteText: h.quoteText })),
          evidenceSuggestions
        );

        if (task === "extract-observations" && openaiClient) {
          evidenceSuggestions = await ensureExtractThemesEvidenceBacked({
            prisma,
            openaiClient,
            modelToUse,
            projectId: synthesisJob.projectId,
            interviewIds,
            parsed,
            evidenceSuggestions,
            baselineHighlights: highlights.map(h => ({ id: h.id, quoteText: h.quoteText })),
            rerunHighlightExtraction
          });
        }

        if (task === "extract-observations") {
          const sMap = mergeSuggestionEntries(evidenceSuggestions);
          const themeList = Array.isArray(parsed.observations)
            ? parsed.observations
            : parsed.themes ?? [];
          const filtered = themeList.filter(
            (t: any) => typeof t?.id === "string" && (sMap.get(t.id)?.length ?? 0) > 0
          );
          parsed.observations = filtered;
          parsed.themes = filtered;
          const keptThemeIds = new Set(filtered.map((t: any) => t.id));
          evidenceSuggestions = suggestionMapToList(sMap).filter(
            e => keptThemeIds.has(e.itemId) && e.highlightIds.length > 0
          );
        }

        const normalizedSources = normalizeOpenVikingSources(openVikingTrace?.find);
        outputData = attachOpenVikingTrace(
          {
            ...outputData,
            evidenceSuggestions,
            normalizedSources,
            evidenceTrace
          },
          openVikingTrace
        );
        ({ expected, covered } = countEvidenceCoverage(task, parsed, evidenceSuggestions));
        const detail =
          expected > 0
            ? `ok evidence ${covered}/${expected}`
            : "ok";
        await prisma.synthesisJob.update({
          where: { id: synthesisJob.id },
          data: {
            rawOutput: raw,
            outputData,
            status: "completed",
            completedAt: new Date(),
            statusDetail: detail
          }
        });
        await persistSynthesisDocument(prisma, synthesisJob, raw, outputData);
        return;
      }
    }

    const merged = attachOpenVikingTrace(outputData, openVikingTrace);
    const normalizedSources = normalizeOpenVikingSources(openVikingTrace?.find);
    const finalOutput =
      merged && typeof merged === "object" && !Array.isArray(merged)
        ? { ...(merged as Record<string, unknown>), normalizedSources, evidenceTrace }
        : merged;
    await prisma.synthesisJob.update({
      where: { id: synthesisJob.id },
      data: {
        rawOutput: raw,
        outputData: typeof finalOutput === "string" ? null : finalOutput,
        status: "completed",
        completedAt: new Date(),
        statusDetail: jsonTasks.has(task) && !parsed ? "completed-json-parse-failed" : "ok"
      }
    });
    await persistSynthesisDocument(prisma, synthesisJob, raw, finalOutput);
  } catch (err) {
    console.error("Synthesis job failed:", err);
    const anyErr = err as any;
    if (anyErr?.response) {
      try {
        console.error(
          "Groq error response:",
          JSON.stringify({ status: anyErr.response.status, data: anyErr.response.data }, null, 2)
        );
      } catch {
        console.error("Groq error response (raw):", anyErr.response);
      }
    }

    await prisma.synthesisJob.update({
      where: { id: synthesisJob.id },
      data: {
        status: "failed",
        statusDetail: err instanceof Error ? err.message : String(err),
        rawOutput:
          synthesisJob.rawOutput ??
          `Synthesis job failed: ${err instanceof Error ? err.message : String(err)}`
      }
    });
  }
}
