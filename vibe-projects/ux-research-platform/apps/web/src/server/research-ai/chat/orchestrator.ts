import OpenAI from "openai";
import type { ZodType } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { PrismaClient } from "@prisma/client";
import {
  llmGroundedAnswerDraftSchema,
  type ChatAnswerSegment,
  type LlmGroundedAnswerDraft
} from "@domain/research-ai/chat-segments";
import type { ChatCompletionEnv } from "@ai/chat-completion-env";
import { resolveLlmModelForTarget } from "@ai/llm-openai-cascade-utils";
import type { ProjectChatLlmResolution } from "@ai/project-chat-llm-routing";
import type { JsonSchemaObject } from "@ai/llm-output-contract";
import { completeStructuredJson } from "@ai/structured-llm-completion";
import { runProjectChatGeminiGroundingJson } from "@web/lib/project-chat-gemini";
import { groundingSourcesToChatSources } from "@web/server/research-ai/grounding-sources-to-chat";
import {
  classifyResearchQuestion,
  type RetrievalStrategy
} from "@web/server/research-ai/chat/classifier";
import {
  buildResearchAiBundle,
  formatRegistryLines
} from "@web/server/research-ai/chat/bundle-builder";
import {
  resolveDraftToSegments,
  singleSegmentFallback
} from "@web/server/research-ai/chat/segment-grounder";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { groundingSourceStableKey } from "@domain/research-ai/global-segment-citations";
import type { GroundingSource } from "@domain/research-ai/source-payload";

function dedupeGroundingSourcesInOrder(sources: GroundingSource[]): GroundingSource[] {
  const seen = new Set<string>();
  const out: GroundingSource[] = [];
  for (const g of sources) {
    const k = groundingSourceStableKey(g);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(g);
  }
  return out;
}

function parseGroundedAnswerDraftFromModelText(text: string): LlmGroundedAnswerDraft | null {
  const t = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const j = JSON.parse(t) as unknown;
    const p = llmGroundedAnswerDraftSchema.safeParse(j);
    if (p.success) return p.data;
    return coerceLooseGroundedAnswerDraft(j);
  } catch {
    return null;
  }
}

function coerceLooseGroundedAnswerDraft(value: unknown): LlmGroundedAnswerDraft | null {
  if (!value || typeof value !== "object") return null;
  const obj = value as Record<string, unknown>;
  const rawAnswer =
    typeof obj.answerText === "string"
      ? obj.answerText
      : typeof obj.answer === "string"
        ? obj.answer
        : typeof obj.response === "string"
          ? obj.response
          : "";
  const rawSegments = Array.isArray(obj.segments)
    ? obj.segments
    : Array.isArray(obj.claims)
      ? obj.claims
      : [];
  const topLevelRefIds = (
    Array.isArray(obj.sourceRefIds)
      ? obj.sourceRefIds
      : Array.isArray(obj.usedRefIds)
        ? obj.usedRefIds
        : []
  )
    .map(ref => {
      if (typeof ref === "string") return ref.trim();
      if (typeof ref === "number" && Number.isFinite(ref)) return String(ref);
      if (ref && typeof ref === "object") {
        const r = ref as Record<string, unknown>;
        if (typeof r.refId === "string") return r.refId.trim();
        if (typeof r.id === "string") return r.id.trim();
      }
      return "";
    })
    .filter(Boolean);

  const segments = rawSegments
    .map((seg, i) => {
      if (!seg || typeof seg !== "object") return null;
      const s = seg as Record<string, unknown>;
      const content =
        typeof s.content === "string"
          ? s.content.trim()
          : typeof s.text === "string"
            ? s.text.trim()
            : typeof s.answer === "string"
              ? s.answer.trim()
              : "";
      if (!content) return null;
      const typeRaw =
        typeof s.type === "string" && s.type.trim().length > 0
          ? s.type.trim().toLowerCase()
          : "text";
      const type: ChatAnswerSegment["type"] =
        typeRaw === "quote" ||
        typeRaw === "bullets" ||
        typeRaw === "warning" ||
        typeRaw === "empty_state"
          ? typeRaw
          : "text";
      const sourceRefIds = (
        Array.isArray(s.sourceRefIds)
          ? s.sourceRefIds
          : Array.isArray(s.sources)
            ? s.sources
            : Array.isArray(s.usedRefIds)
              ? s.usedRefIds
              : []
      )
        .map(ref => {
          if (typeof ref === "string") return ref.trim();
          if (typeof ref === "number" && Number.isFinite(ref)) return String(ref);
          if (ref && typeof ref === "object") {
            const r = ref as Record<string, unknown>;
            if (typeof r.refId === "string") return r.refId.trim();
            if (typeof r.id === "string") return r.id.trim();
          }
          return "";
        })
        .filter(Boolean);
      return {
        id: typeof s.id === "string" && s.id.trim().length > 0 ? s.id : `seg-${i + 1}`,
        type,
        content,
        sourceRefIds
      };
    })
    .filter((seg): seg is LlmGroundedAnswerDraft["segments"][number] => Boolean(seg));

  const answerText =
    rawAnswer.trim() ||
    segments
      .filter(seg => seg.type === "text" || seg.type === "bullets" || seg.type === "quote")
      .map(seg => seg.content)
      .join("\n\n")
      .trim();

  if (!answerText) return null;
  if (segments.length === 0 && topLevelRefIds.length > 0) {
    return {
      answerText,
      segments: [
        {
          id: "seg-1",
          type: "text",
          content: answerText,
          sourceRefIds: topLevelRefIds
        }
      ]
    };
  }
  if (segments.length === 0) return null;
  const hasAnyRefs = segments.some(seg => seg.sourceRefIds.length > 0);
  if (!hasAnyRefs && topLevelRefIds.length > 0) {
    return {
      answerText,
      segments: segments.map((seg, i) =>
        i === 0 ? { ...seg, sourceRefIds: topLevelRefIds } : seg
      )
    };
  }
  return { answerText, segments };
}

function emptyEvidenceResponse(args: {
  strategy: RetrievalStrategy;
  toolCalls: string[];
}): {
  answer: string;
  segments: ChatAnswerSegment[];
  chatSources: ProjectChatSource[];
  retrieval: { strategy: string; toolCalls: string[] };
  structuredOk: boolean;
  emptyEvidenceFallback: boolean;
} {
  const msg =
    "I couldn't find research evidence in this project yet (no chunks or linked materials surfaced). Add interviews, feedback, coded chunks, or other evidence, then try again.";
  return {
    answer: msg,
    segments: [
      {
        id: "seg-empty-evidence",
        type: "empty_state",
        content: msg,
        sources: []
      }
    ],
    chatSources: [],
    retrieval: {
      strategy: args.strategy,
      toolCalls: [...args.toolCalls, "empty_bundle_strict"]
    },
    structuredOk: true,
    emptyEvidenceFallback: true
  };
}

export async function runGroundedChatLayers(args: {
  prisma: PrismaClient;
  projectId: string;
  userQuestion: string;
  modelId: string;
  routing: ProjectChatLlmResolution;
  /** Base system prompt (metadata + retrieval text). */
  systemPrompt: string;
  maxTokensOut: number;
  temperature?: number;
  /** Existing OpenAI-compatible client when routing.kind is openai_compatible */
  openaiClient: OpenAI | null;
  routingEnv?: { baseUrl: string; apiKey: string };
  /** When set with openaiClient, maps local-style ids to cloud ids (e.g. Groq) via {@link resolveLlmModelForTarget}. */
  chatTransportEnv?: ChatCompletionEnv | null;
}): Promise<{
  answer: string;
  segments: ChatAnswerSegment[];
  chatSources: ProjectChatSource[];
  retrieval: {
    strategy: string;
    toolCalls: string[];
  };
  structuredOk: boolean;
  emptyEvidenceFallback?: boolean;
}> {
  const strategy = classifyResearchQuestion(args.userQuestion);
  const bundle = await buildResearchAiBundle(args.prisma, {
    projectId: args.projectId,
    query: args.userQuestion,
    strategy
  });

  const toolCalls = [`buildResearchAiBundle:${strategy}`];

  if (bundle.linkedSources.length === 0) {
    return emptyEvidenceResponse({ strategy, toolCalls });
  }

  const registryBlock =
    bundle.linkedSources.length > 0
      ? [
          "",
          "GROUNDING_SOURCE_REGISTRY (use ONLY these ref ids in segment.sourceRefIds):",
          formatRegistryLines(bundle.byRefId),
          "",
          "SEGMENT_RULES:",
          "Return JSON matching the schema. Split the answer into segments so each claim block lists the ref ids that support it.",
          "In each segment's `content`, place numeric citations [1], [2], ... immediately after the sentence or clause they support (not bunched only at the end of the segment).",
          "Citation numbers are 1-based indexes into that segment's `sourceRefIds` array (first ref is [1], second is [2], etc.).",
          "Use one citation marker group per supported clause when possible; merge refs as [1][2] when one clause uses multiple sources.",
          "Prefer chunk:* refs for verbatim user evidence when your claim rests on what participants said.",
          "Do not use type text or bullets for factual claims without at least one sourceRefId and matching [1] citations in that segment.",
          "If evidence is missing for a claim, use type warning for that segment or omit unsupported refs.",
          "answerText must be plain prose (no markdown headings required)."
        ].join("\n")
      : "";

  const fullSystem = `${args.systemPrompt}${registryBlock}`;
  const temp = args.temperature ?? 0.2;

  if (args.routing.kind === "google_gemini") {
    const raw = await runProjectChatGeminiGroundingJson({
      apiKey: args.routing.apiKey,
      modelId: args.routing.modelId,
      system: fullSystem,
      user: args.userQuestion,
      maxTokens: args.maxTokensOut,
      temperature: temp
    });
    const draft = parseGroundedAnswerDraftFromModelText(raw);
    if (draft?.answerText?.trim() && Array.isArray(draft.segments)) {
      const segments = resolveDraftToSegments(draft, bundle.byRefId);
      const chatSources = groundingSourcesToChatSources(
        args.projectId,
        dedupeGroundingSourcesInOrder(segments.flatMap(s => s.sources))
      );
      return {
        answer: draft.answerText.trim(),
        segments,
        chatSources,
        retrieval: { strategy, toolCalls },
        structuredOk: true
      };
    }
    const prose = raw.trim();
    const segments: ChatAnswerSegment[] = [
      {
        id: "seg-gemini-json-fallback",
        type: "warning",
        content:
          "Structured grounding was not returned (JSON was invalid). Verify claims using the linked sources below.",
        sources: []
      },
      ...singleSegmentFallback(prose || " ", bundle.linkedSources)
    ];
    return {
      answer: prose || segments[1]?.content || "",
      segments,
      chatSources: groundingSourcesToChatSources(args.projectId, bundle.linkedSources),
      retrieval: { strategy, toolCalls },
      structuredOk: false
    };
  }

  const client = args.openaiClient;
  const env = args.routingEnv;
  const transport = args.chatTransportEnv ?? null;
  const apiModelId =
    transport && client
      ? resolveLlmModelForTarget(args.modelId, transport)
      : args.modelId;
  if (!client || !env) {
    const answer =
      "[Grounded chat unavailable: missing OpenAI-compatible client configuration]";
    return {
      answer,
      segments: singleSegmentFallback(answer, bundle.linkedSources),
      chatSources: groundingSourcesToChatSources(args.projectId, bundle.linkedSources),
      retrieval: { strategy, toolCalls },
      structuredOk: false
    };
  }

  const jsonSchema = zodToJsonSchema(llmGroundedAnswerDraftSchema as never, {
    name: "GroundedChatAnswer",
    $refStrategy: "none"
  }) as JsonSchemaObject;

  const structured = await completeStructuredJson(
    client,
    {
      baseUrl: env.baseUrl,
      apiKey: env.apiKey,
      model: apiModelId,
      system: fullSystem,
      user: args.userQuestion,
      schema: llmGroundedAnswerDraftSchema as unknown as ZodType<LlmGroundedAnswerDraft>,
      jsonSchema,
      schemaName: "GroundedChatAnswer",
      taskLabel: "project_chat_grounded_segments",
      jobType: "project_chat",
      maxTokens: Math.min(args.maxTokensOut + 400, 4096),
      temperature: temp,
      strictJsonSchema: false
    }
  );

  if (structured.ok) {
    const segments = resolveDraftToSegments(structured.data, bundle.byRefId);
    const chatSources = groundingSourcesToChatSources(
      args.projectId,
      dedupeGroundingSourcesInOrder(segments.flatMap(s => s.sources))
    );
    return {
      answer: structured.data.answerText.trim(),
      segments,
      chatSources,
      retrieval: { strategy, toolCalls },
      structuredOk: true
    };
  }

  const looseDraft = structured.raw
    ? parseGroundedAnswerDraftFromModelText(structured.raw)
    : null;
  if (looseDraft?.answerText?.trim() && Array.isArray(looseDraft.segments)) {
    const segments = resolveDraftToSegments(looseDraft, bundle.byRefId);
    const chatSources = groundingSourcesToChatSources(
      args.projectId,
      dedupeGroundingSourcesInOrder(segments.flatMap(s => s.sources))
    );
    return {
      answer: looseDraft.answerText.trim(),
      segments,
      chatSources,
      retrieval: {
        strategy,
        toolCalls: [...toolCalls, "structured_loose_recovery"]
      },
      structuredOk: true
    };
  }

  const resp = await client.chat.completions.create({
    model: apiModelId,
    messages: [
      { role: "system", content: fullSystem },
      { role: "user", content: args.userQuestion }
    ],
    max_tokens: args.maxTokensOut,
    temperature: temp
  });
  const prose = (resp.choices?.[0]?.message?.content ?? "").trim();
  const segmentsBase = singleSegmentFallback(
    prose || structured.raw.slice(0, 8000),
    bundle.linkedSources
  );
  const segments: ChatAnswerSegment[] =
    bundle.linkedSources.length > 0
      ? [
          {
            id: "seg-structured-fallback",
            type: "warning",
            content:
              "Structured citations were not verified (model did not return valid JSON). Check linked sources before relying on specifics.",
            sources: []
          },
          ...segmentsBase
        ]
      : segmentsBase;
  return {
    answer: prose || segmentsBase[0]?.content || "",
    segments,
    chatSources: groundingSourcesToChatSources(args.projectId, bundle.linkedSources),
    retrieval: { strategy, toolCalls },
    structuredOk: false
  };
}
