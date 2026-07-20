import type { PrismaClient } from "@prisma/client";
import {
  budgetForTask,
  completeOpenAiCompatibleChat,
  completeOpenAiCompatibleChatWithCascade,
  type LocalLlmChatParams,
  type LocalLlmChatResult
} from "@ux-platform/ai";
import { openAiCascadeForWorkflowModel } from "./llm-completion.js";
import {
  README_SYSTEM_BOOTSTRAP,
  README_SYSTEM_MARKDOWN_FALLBACK,
  README_SYSTEM_REFRESH
} from "./readme-prompts.js";
import { runWithLlmTimeout } from "./util.js";
import { gatherReadmeOpenVikingContext } from "./readme-openviking-context.js";

const CAP = 15;
const EXCERPT = 280;

export type ReadmeRefreshMode = "refresh" | "bootstrap";

function excerpt(s: string | null | undefined): string {
  if (!s) return "";
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= EXCERPT ? t : `${t.slice(0, EXCERPT)}…`;
}

function jsonStringList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}

function parseJsonFromModel(raw: string): any | null {
  const cleaned = raw.replace(/^```json?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(cleaned.slice(first, last + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

type ParsedReadmeJson = {
  markdown: string;
  title?: string;
  changeSummary?: string;
};

function tryParseReadmeResponse(text: string): ParsedReadmeJson | null {
  const parsed = parseJsonFromModel(text);
  if (parsed && typeof parsed.markdown === "string" && parsed.markdown.trim()) {
    return {
      markdown: parsed.markdown.trim(),
      title: typeof parsed.title === "string" ? parsed.title.trim() : undefined,
      changeSummary:
        typeof parsed.changeSummary === "string" ? parsed.changeSummary.trim() : undefined
    };
  }
  return null;
}

type SinceCounts = {
  interviews: number;
  themes: number;
  observations: number;
  roadmapItems: number;
  recommendations: number;
  highlights: number;
  personas: number;
  journeySteps: number;
  usabilityTasks: number;
  researchPlans: number;
  synthesisJobsCompleted: number;
};

async function countSince(
  prisma: PrismaClient,
  projectId: string,
  baseline: Date
): Promise<SinceCounts> {
  const gt = { gt: baseline };

  const [
    interviews,
    themes,
    observations,
    roadmapItems,
    recommendations,
    highlights,
    personas,
    journeySteps,
    usabilityTasks,
    researchPlans,
    synthesisJobsCompleted
  ] = await Promise.all([
    prisma.interview.count({
      where: {
        projectId,
        OR: [{ createdAt: gt }, { updatedAt: gt }]
      }
    }),
    prisma.theme.count({
      where: {
        projectId,
        OR: [{ createdAt: gt }, { updatedAt: gt }]
      }
    }),
    prisma.observation.count({
      where: {
        projectId,
        OR: [{ createdAt: gt }, { updatedAt: gt }]
      }
    }),
    prisma.roadmapItem.count({
      where: {
        projectId,
        OR: [{ createdAt: gt }, { updatedAt: gt }]
      }
    }),
    prisma.recommendation.count({
      where: {
        projectId,
        OR: [{ createdAt: gt }, { updatedAt: gt }]
      }
    }),
    prisma.highlight.count({
      where: {
        projectId,
        OR: [{ createdAt: gt }, { updatedAt: gt }]
      }
    }),
    prisma.persona.count({
      where: { projectId, OR: [{ createdAt: gt }, { updatedAt: gt }] }
    }),
    prisma.journeyStep.count({
      where: { projectId, createdAt: gt }
    }),
    prisma.usabilityTask.count({
      where: { projectId, createdAt: gt }
    }),
    prisma.researchPlan.count({
      where: { projectId, createdAt: gt }
    }),
    prisma.synthesisJob.count({
      where: {
        projectId,
        status: "completed",
        OR: [{ completedAt: { gt: baseline } }, { createdAt: gt }]
      }
    })
  ]);

  return {
    interviews,
    themes,
    observations,
    roadmapItems,
    recommendations,
    highlights,
    personas,
    journeySteps,
    usabilityTasks,
    researchPlans,
    synthesisJobsCompleted
  };
}

function sumSince(c: SinceCounts): number {
  return (
    c.interviews +
    c.themes +
    c.observations +
    c.roadmapItems +
    c.recommendations +
    c.highlights +
    c.personas +
    c.journeySteps +
    c.usabilityTasks +
    c.researchPlans +
    c.synthesisJobsCompleted
  );
}

function formatSinceLine(c: SinceCounts): string {
  const parts: string[] = [];
  if (c.interviews) parts.push(`${c.interviews} interview(s)`);
  if (c.themes) parts.push(`${c.themes} taxonomy theme(s)`);
  if (c.observations) parts.push(`${c.observations} observation(s)`);
  if (c.roadmapItems) parts.push(`${c.roadmapItems} roadmap item(s)`);
  if (c.recommendations) parts.push(`${c.recommendations} recommendation(s)`);
  if (c.highlights) parts.push(`${c.highlights} highlight(s)`);
  if (c.personas) parts.push(`${c.personas} persona(s)`);
  if (c.journeySteps) parts.push(`${c.journeySteps} journey step(s)`);
  if (c.usabilityTasks) parts.push(`${c.usabilityTasks} usability task(s)`);
  if (c.researchPlans) parts.push(`${c.researchPlans} research plan(s)`);
  if (c.synthesisJobsCompleted) parts.push(`${c.synthesisJobsCompleted} completed synthesis run(s)`);
  return parts.length ? `Since last README: ${parts.join(", ")}.` : "No new activity since last README revision.";
}

function buildParticipantsBlock(
  participants: {
    displayName: string | null;
    email: string | null;
    roleTitle: string | null;
    persona: { name: string } | null;
  }[],
  totalCount: number
): string {
  const lines = participants.map(p => {
    const name = p.displayName?.trim() || "(unnamed)";
    const em = p.email?.trim();
    const role = p.roleTitle?.trim();
    const archetype = p.persona?.name?.trim();
    let line = em ? `- ${name} <${em}>` : `- ${name}`;
    const meta: string[] = [];
    if (role) meta.push(`role: ${role}`);
    if (archetype) meta.push(`persona: ${archetype}`);
    if (meta.length > 0) line += ` — ${meta.join("; ")}`;
    return line;
  });
  return [
    `PARTICIPANTS (${totalCount} total, up to ${CAP} listed):`,
    ...lines,
    totalCount > CAP ? `… and ${totalCount - CAP} more not listed.` : ""
  ]
    .filter(Boolean)
    .join("\n");
}

function buildJsonUserPrompt(args: {
  mode: ReadmeRefreshMode;
  baselineAt: Date;
  currentTitle: string;
  currentMarkdown: string;
  metaBlock: string;
  artifactBlock: string;
  sinceLine: string;
  openVikingBlock: string;
  strictRetry?: boolean;
}): string {
  const {
    mode,
    baselineAt,
    currentTitle,
    currentMarkdown,
    metaBlock,
    artifactBlock,
    sinceLine,
    openVikingBlock
  } = args;

  const intro =
    mode === "bootstrap"
      ? [
          "This is an INITIAL README: there is little or no existing published content. Write a first draft for stakeholders.",
          "Use ONLY facts from PROJECT_METADATA, PARTICIPANTS, ARTIFACT_SUMMARY, and SINCE_LAST_README.",
          "Put longer narrative or optional detail under ## Notes so the top stays scannable.",
          "",
          "Required sections in markdown (use ## headings in this order), keep each section concise:",
          "## Snapshot — status, product area, high-level evidence counts; stakeholder-facing.",
          "## Where we are in the app — short bullets naming app areas (e.g. Interviews, Coding & themes, Project map, Codebook, Synthesis) as plain text; do not invent URLs.",
          "## Project overview — name, what this research is for.",
          "## Goals and scope — infer from summary and artifacts; do not invent goals not supported by data.",
          "## Participants — who is in the study (from PARTICIPANTS block); if none, say so.",
          "## Evidence and artifacts — interviews, themes, observations, deliverables, roadmap at a high level.",
          "## Key themes and findings — from ARTIFACT_SUMMARY; no fabrication.",
          "## Research trail — factual: counts, synthesis tasks from ARTIFACT_SUMMARY only.",
          "## Current status — one short paragraph.",
          "## Next steps — optional, only if implied by data.",
          "## Notes — optional longer narrative, links, or context for readers who want depth."
        ]
      : [
          "Update the living README from current content and new activity.",
          "Put longer narrative or optional detail under ## Notes so the top stays scannable.",
          "",
          "Required sections in markdown (use ## headings in this order), be concise:",
          "## Snapshot — what changed or what matters now (from metadata + current README + activity).",
          "## Where we are in the app — short bullets naming app areas (e.g. Interviews, Coding & themes, Project map, Codebook, Synthesis) as plain text; do not invent URLs.",
          "## Project overview — what this research is about (metadata + README).",
          "## Current findings — themes, observations, interview takeaways, deliverables headline, roadmap.",
          "## Research trail — factual only from ARTIFACT_SUMMARY and SINCE_LAST_README; no invented dates.",
          "## Next steps — optional, only if implied by data.",
          "## Notes — optional longer narrative; preserve useful prose from CURRENT_README_MARKDOWN here when appropriate.",
          "Preserve accurate content from CURRENT_README_MARKDOWN where still valid; update obsolete parts."
        ];

  const ovSection =
    openVikingBlock.trim().length > 0
      ? [
          "",
          "=== OpenViking excerpts (supplementary semantic retrieval; may overlap DB — never contradict ARTIFACT_SUMMARY or PROJECT_METADATA) ===",
          openVikingBlock.trim(),
          ""
        ]
      : [];

  const base = [
    "You must output a single JSON object (valid JSON). The word JSON appears in this instruction.",
    "",
    "BASELINE_README_TIME_UTC:",
    baselineAt.toISOString(),
    "",
    "CURRENT_README_TITLE:",
    currentTitle,
    "",
    "CURRENT_README_MARKDOWN:",
    currentMarkdown.slice(0, 60_000),
    "",
    "PROJECT_METADATA:",
    metaBlock,
    "",
    "ARTIFACT_SUMMARY:",
    artifactBlock.slice(0, 80_000),
    "",
    "SINCE_LAST_README:",
    sinceLine,
    ...ovSection,
    "",
    ...intro,
    "",
    'JSON keys: "title" (short string), "changeSummary" (one line for the researcher), "markdown" (full GFM body).',
    "No text before or after the JSON object. No markdown code fences around the JSON."
  ];

  if (args.strictRetry) {
    base.push(
      "",
      "CRITICAL: Your entire reply must be one parseable JSON object with keys title, changeSummary, markdown only. " +
        "Escape any double quotes inside markdown strings properly. Do not truncate."
    );
  }

  return base.join("\n");
}

function buildMarkdownFallbackUserPrompt(args: {
  mode: ReadmeRefreshMode;
  baselineAt: Date;
  currentTitle: string;
  currentMarkdown: string;
  metaBlock: string;
  artifactBlock: string;
  sinceLine: string;
  openVikingBlock: string;
}): string {
  const headings =
    args.mode === "bootstrap"
      ? "## Snapshot\n## Where we are in the app\n## Project overview\n## Goals and scope\n## Participants\n## Evidence and artifacts\n## Key themes and findings\n## Research trail\n## Current status\n## Next steps\n## Notes"
      : "## Snapshot\n## Where we are in the app\n## Project overview\n## Current findings\n## Research trail\n## Next steps\n## Notes";

  const ov =
    args.openVikingBlock.trim().length > 0
      ? [
          "",
          "=== OpenViking excerpts (supplementary; do not contradict structured data) ===",
          args.openVikingBlock.trim()
        ]
      : [];

  return [
    "Write a concise GFM README using ONLY the data below. Include these sections:",
    headings,
    "",
    "BASELINE_README_TIME_UTC:",
    args.baselineAt.toISOString(),
    "",
    "CURRENT_README_TITLE:",
    args.currentTitle,
    "",
    "CURRENT_README_MARKDOWN (preserve accurate parts when updating):",
    args.currentMarkdown.slice(0, 40_000),
    "",
    "PROJECT_METADATA:",
    args.metaBlock,
    "",
    "ARTIFACT_SUMMARY:",
    args.artifactBlock.slice(0, 60_000),
    "",
    "SINCE_LAST_README:",
    args.sinceLine,
    ...ov
  ].join("\n");
}

function completeReadmeRefreshChat(
  openaiClient: unknown,
  params: LocalLlmChatParams
): Promise<LocalLlmChatResult> {
  const cascade = openAiCascadeForWorkflowModel(params.model);
  if (cascade.length > 0) {
    return completeOpenAiCompatibleChatWithCascade(cascade, params);
  }
  return completeOpenAiCompatibleChat(openaiClient, params);
}

async function localLlmCompletion(
  openaiClient: unknown,
  llmModel: string,
  system: string,
  user: string,
  jsonObjectMode: boolean
): Promise<string> {
  const readmeBudget = budgetForTask("readme_refresh");
  const userPrompt = user.slice(0, 120_000);

  try {
    const out = await runWithLlmTimeout(
      120_000,
      "readme-refresh LLM",
      signal =>
        completeReadmeRefreshChat(openaiClient, {
          model: llmModel,
          system,
          user: userPrompt,
          maxTokens: readmeBudget.maxTokens,
          temperature: readmeBudget.temperature,
          signal,
          responseFormatJsonObject: jsonObjectMode,
          jobType: "readme_refresh",
          step: jsonObjectMode ? "json_mode" : "markdown_mode"
        })
    );
    return out.content ?? "";
  } catch (e) {
    if (jsonObjectMode) {
      console.warn(
        "[readme-refresh] json_object response_format failed, retrying without response_format:",
        e instanceof Error ? e.message : String(e)
      );
      const out = await runWithLlmTimeout(
        120_000,
        "readme-refresh LLM no-json-mode",
        signal =>
          completeReadmeRefreshChat(openaiClient, {
            model: llmModel,
            system,
            user: userPrompt,
            maxTokens: readmeBudget.maxTokens,
            temperature: readmeBudget.temperature,
            signal,
            jobType: "readme_refresh",
            step: "json_fallback_text"
          })
      );
      return out.content ?? "";
    }
    throw e;
  }
}

async function runReadmeLlm(
  openaiClient: unknown,
  llmModel: string,
  mode: ReadmeRefreshMode,
  promptArgs: {
    baselineAt: Date;
    currentTitle: string;
    currentMarkdown: string;
    metaBlock: string;
    artifactBlock: string;
    sinceLine: string;
    openVikingBlock: string;
  },
  projectName: string,
  sinceLine: string
): Promise<ParsedReadmeJson> {
  const system = mode === "bootstrap" ? README_SYSTEM_BOOTSTRAP : README_SYSTEM_REFRESH;

  const user1 = buildJsonUserPrompt({ mode, ...promptArgs });
  let text = await localLlmCompletion(openaiClient, llmModel, system, user1, true);
  let parsed = tryParseReadmeResponse(text);

  if (!parsed) {
    console.warn("[readme-refresh] JSON parse failed, retrying once with stricter instruction");
    const user2 = buildJsonUserPrompt({ mode, ...promptArgs, strictRetry: true });
    text = await localLlmCompletion(openaiClient, llmModel, system, user2, true);
    parsed = tryParseReadmeResponse(text);
  }

  if (!parsed) {
    console.warn("[readme-refresh] JSON still invalid; using markdown-only fallback completion");
    const userMd = buildMarkdownFallbackUserPrompt({ mode, ...promptArgs });
    const md = await localLlmCompletion(
      openaiClient,
      llmModel,
      README_SYSTEM_MARKDOWN_FALLBACK,
      userMd,
      false
    );
    const body = md.trim();
    if (!body) {
      return {
        markdown: `# ${projectName}\n\n_(Could not generate README content.)_\n`,
        title: projectName,
        changeSummary: `${sinceLine} (LLM returned empty markdown fallback.)`
      };
    }
    return {
      markdown: body,
      title: projectName,
      changeSummary:
        mode === "bootstrap"
          ? "Initial README draft (markdown fallback after JSON parse issues)."
          : `${sinceLine} (markdown fallback after JSON parse issues.)`
    };
  }

  return parsed;
}

/**
 * Builds snapshot, optionally calls the local LLM, creates suggestion or applies revision.
 */
export async function runReadmeRefreshJob(
  prisma: PrismaClient,
  openaiClient: unknown | null,
  llmModel: string,
  projectId: string,
  mode: ReadmeRefreshMode = "refresh"
): Promise<void> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      readme: {
        include: { currentRevision: true }
      }
    }
  });

  if (!project) {
    console.warn("[readme-refresh] project not found", projectId);
    return;
  }

  const readme = project.readme;
  const rev = readme?.currentRevision;
  const baselineAt = rev?.createdAt ?? project.createdAt;
  const currentMarkdown = rev?.contentMarkdown ?? "";
  const currentTitle = rev?.title ?? project.name;

  const since = await countSince(prisma, projectId, baselineAt);
  const noActivity = sumSince(since) === 0;

  const [
    interviews,
    taxonomyThemes,
    observations,
    roadmapItems,
    recommendations,
    personas,
    journeySteps,
    usabilityTasks,
    latestPlan,
    synthesisRecent,
    participantsTop,
    participantCount
  ] = await Promise.all([
    prisma.interview.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: CAP,
      select: {
        id: true,
        title: true,
        status: true,
        summaryText: true,
        createdAt: true,
        updatedAt: true
      }
    }),
    prisma.theme.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: CAP,
      select: { name: true, observationCount: true, confidence: true }
    }),
    prisma.observation.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: CAP,
      select: { name: true, summary: true }
    }),
    prisma.roadmapItem.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: CAP,
      select: { title: true, status: true, priority: true, effort: true }
    }),
    prisma.recommendation.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: CAP,
      select: { title: true, status: true, priority: true, effort: true }
    }),
    prisma.persona.findMany({
      where: { projectId },
      orderBy: { sortOrder: "asc" },
      take: CAP,
      select: { name: true }
    }),
    prisma.journeyStep.findMany({
      where: { projectId },
      orderBy: { sortOrder: "asc" },
      take: CAP,
      select: { stage: true }
    }),
    prisma.usabilityTask.findMany({
      where: { projectId },
      orderBy: { sortOrder: "asc" },
      take: CAP,
      select: { name: true }
    }),
    prisma.researchPlan.findFirst({
      where: { projectId },
      orderBy: { createdAt: "desc" }
    }),
    prisma.synthesisJob.findMany({
      where: { projectId, status: "completed" },
      orderBy: { completedAt: "desc" },
      take: CAP,
      select: {
        task: true,
        outputType: true,
        completedAt: true,
        statusDetail: true
      }
    }),
    prisma.participant.findMany({
      where: { projectId, archivedAt: null },
      orderBy: { createdAt: "asc" },
      take: CAP,
      select: { displayName: true, email: true, roleTitle: true, persona: { select: { name: true } } }
    }),
    prisma.participant.count({
      where: { projectId, archivedAt: null }
    })
  ]);

  const planQuestions = latestPlan
    ? jsonStringList(latestPlan.primaryQuestions).length
    : 0;
  const planObjectives = latestPlan
    ? jsonStringList(latestPlan.usabilityObjectives).length
    : 0;

  const participantsBlock = buildParticipantsBlock(participantsTop, participantCount);

  const artifactBlock = [
    participantsBlock,
    "",
    `INTERVIEWS (${interviews.length} shown, max ${CAP}):`,
    ...interviews.map(
      (i: {
        id: string;
        title: string | null;
        status: string;
        summaryText: string | null;
      }) =>
        `- ${i.title || i.status || i.id}: ${excerpt(i.summaryText)} [${i.status}]`
    ),
    "",
    `THEME CATALOG (${taxonomyThemes.length}):`,
    ...taxonomyThemes.map(
      (t: { name: string; observationCount: number; confidence: number | null }) =>
        `- ${t.name} (${t.observationCount} obs${t.confidence != null ? `, conf ${Math.round(t.confidence * 100)}%` : ""})`
    ),
    "",
    `OBSERVATIONS (${observations.length}):`,
    ...observations.map(
      (o: { name: string; summary: string | null }) =>
        `- ${o.name}: ${excerpt(o.summary)}`
    ),
    "",
    `ROADMAP (${roadmapItems.length}):`,
    ...roadmapItems.map(
      (r: {
        title: string;
        status: string;
        priority: string | null;
        effort: string | null;
      }) =>
        `- ${r.title} [${r.status}]${r.priority ? ` pri:${r.priority}` : ""}${r.effort ? ` effort:${r.effort}` : ""}`
    ),
    "",
    `RECOMMENDATIONS (${recommendations.length}):`,
    ...recommendations.map(
      (r: {
        title: string;
        status: string;
        priority: string | null;
        effort: string | null;
      }) =>
        `- ${r.title} [${r.status}]${r.priority ? ` pri:${r.priority}` : ""}${r.effort ? ` effort:${r.effort}` : ""}`
    ),
    "",
    `DELIVERABLES: personas ${personas.length}, journey steps ${journeySteps.length}, usability tasks ${usabilityTasks.length}; latest plan: ${planQuestions} questions, ${planObjectives} usability objectives.`,
    personas.length
      ? `Personas: ${personas.map((p: { name: string }) => p.name).join("; ")}`
      : "",
    journeySteps.length
      ? `Journey: ${journeySteps.map((s: { stage: string }) => s.stage).join(" → ")}`
      : "",
    usabilityTasks.length
      ? `Usability tasks: ${usabilityTasks.map((t: { name: string }) => t.name).join("; ")}`
      : "",
    "",
    `RECENT COMPLETED SYNTHESIS (${synthesisRecent.length}):`,
    ...synthesisRecent.map(
      (j: {
        task: string;
        outputType: string;
        completedAt: Date | null;
        statusDetail: string | null;
      }) =>
        `- ${j.task} (${j.outputType}) ${j.completedAt?.toISOString().slice(0, 10) ?? "?"} ${j.statusDetail ? `— ${excerpt(j.statusDetail)}` : ""}`
    )
  ]
    .filter(Boolean)
    .join("\n");

  const metaBlock = [
    `name: ${project.name}`,
    `status: ${project.status}`,
    `productArea: ${project.productArea ?? "(none)"}`,
    `summary: ${excerpt(project.summary)}`,
    `projectCreated: ${project.createdAt.toISOString()}`
  ].join("\n");

  const sinceLine = formatSinceLine(since);

  const readmeRow = await prisma.projectReadme.upsert({
    where: { projectId },
    update: {},
    create: { projectId }
  });

  let suggestedTitle = currentTitle;
  let suggestedMarkdown = currentMarkdown;
  let changeSummary = sinceLine;

  const skipNoActivity = mode === "refresh" && noActivity;

  if (skipNoActivity) {
    changeSummary = "No new activity since last README revision.";
    suggestedMarkdown =
      currentMarkdown.trim().length > 0
        ? currentMarkdown
        : `# ${project.name}\n\n${changeSummary}\n`;
  } else if (!openaiClient) {
    if (mode === "bootstrap") {
      changeSummary = `${sinceLine} (LM_SERVER_BASE_URL not set — stub initial README.)`;
      const pLines =
        participantsTop.length > 0
          ? participantsTop
              .map((p: { displayName: string | null; email: string | null }) => {
                const n = p.displayName?.trim() || "(unnamed)";
                return p.email?.trim() ? `- ${n} (${p.email.trim()})` : `- ${n}`;
              })
              .join("\n")
          : "_No participants linked yet._";
      suggestedMarkdown = [
        `# ${project.name}`,
        "",
        "## Snapshot",
        excerpt(project.summary) || "_No summary yet._",
        "",
        "## Where we are in the app",
        "- Interviews — session transcripts and analysis",
        "- Coding & themes — codebook and chunks",
        "- Project map — evidence and outcomes",
        "- Synthesis — runs and deliverables",
        "",
        "## Participants",
        pLines,
        "",
        "## Evidence snapshot",
        `- Interviews (sample): ${interviews.length}`,
        `- Theme catalog: ${taxonomyThemes.length}, Observations: ${observations.length}`,
        `- Roadmap items: ${roadmapItems.length}, Recommendations: ${recommendations.length}`,
        "",
        "## Research trail",
        sinceLine,
        "",
        "## Notes",
        "_Set LM_SERVER_BASE_URL (and LM_SERVER_API_KEY) on the worker for a full AI draft._"
      ].join("\n");
    } else {
      changeSummary = `${sinceLine} (LM_SERVER_BASE_URL not set — stub refresh.)`;
      suggestedMarkdown =
        currentMarkdown.trim().length > 0
          ? `${currentMarkdown}\n\n---\n\n## Auto-refresh note\n\n${sinceLine}\n`
          : `# ${project.name}\n\n## Activity\n\n${sinceLine}\n`;
    }
  } else {
    const openVikingBlock = await gatherReadmeOpenVikingContext(projectId);
    const promptArgs = {
      baselineAt,
      currentTitle,
      currentMarkdown,
      metaBlock,
      artifactBlock,
      sinceLine,
      openVikingBlock
    };
    const out = await runReadmeLlm(
      openaiClient,
      llmModel,
      mode,
      promptArgs,
      project.name,
      sinceLine
    );
    suggestedMarkdown = out.markdown;
    suggestedTitle = out.title?.trim() || project.name;
    changeSummary = out.changeSummary?.trim() || sinceLine;
  }

  const autoApply =
    (process.env.README_AI_AUTO_APPLY ?? "").toLowerCase().trim() === "true" ||
    (process.env.README_AI_AUTO_APPLY ?? "").trim() === "1";

  if (autoApply) {
    const count = await prisma.projectReadmeRevision.count({
      where: { projectReadmeId: readmeRow.id }
    });
    await prisma.$transaction(async tx => {
      const newRev = await tx.projectReadmeRevision.create({
        data: {
          projectReadmeId: readmeRow.id,
          versionNumber: count + 1,
          title: suggestedTitle,
          contentMarkdown: suggestedMarkdown,
          changeSummary,
          source: "ai"
        }
      });
      await tx.projectReadme.update({
        where: { id: readmeRow.id },
        data: { currentRevisionId: newRev.id }
      });
    });
    console.log("[readme-refresh] auto-applied revision for project", projectId, "mode=", mode);
    return;
  }

  await prisma.projectReadmeSuggestion.create({
    data: {
      projectReadmeId: readmeRow.id,
      suggestedTitle,
      suggestedContentMarkdown: suggestedMarkdown,
      changeSummary,
      status: "pending",
      source: "ai",
      fromEntityType: "project",
      fromEntityId: projectId
    }
  });

  console.log("[readme-refresh] created suggestion for project", projectId, "mode=", mode);
}
