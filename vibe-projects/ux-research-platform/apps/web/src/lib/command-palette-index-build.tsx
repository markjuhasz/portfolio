import type { ComponentType } from "react";
import { WORKBENCH_TEMPLATE_IDS } from "@ux-platform/synthesis-workflow";
import {
  BadgeCheck,
  ClipboardList,
  Compass,
  Database,
  FileText,
  Home,
  Layers,
  Lightbulb,
  ListChecks,
  MessageCircle,
  PlusCircle,
  Quote,
  Route,
  Sparkles,
  SquareStack,
  User,
  UserCircle,
  Workflow
} from "lucide-react";

import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";
import {
  paletteInterviewDisplayLabel,
  participantNamesFromInterviewParticipants
} from "@web/lib/interview-draft-label";
import { WORKBENCH_TEMPLATE_LABELS } from "@web/lib/workbench-template-labels";

export type CommandItem = {
  id: string;
  section: string;
  label: string;
  subtitle?: string;
  keywords?: string[];
  href?: string;
  icon: ComponentType<{ className?: string }>;
  shortcutLabel?: string;
  onSelect?: () => void;
  /** Full searchable body for palette primary line, preview, and keyword windows (e.g. evidence quote). */
  sourcePreviewText?: string;
  /** Untruncated subtitle source for keyword-aware secondary line (e.g. observation summary). */
  paletteSubtitleSource?: string;
  /** Session row: structured quick-find preview (date, participants, transcript). */
  paletteSessionPreview?: CommandItemSessionPreview;
};

export type CommandItemSessionPreview = {
  dateLine: string;
  participantsLine: string;
  transcript: string;
};

/** Palette sections that carry text-backed rows (show hover preview, keyword windows). */
const TEXT_PREVIEW_SECTIONS = new Set([
  "Documents",
  "Evidence",
  "Observations",
  "Recommendations",
  "Sessions",
  "Codebook tags",
  "Participants",
  "Research plans",
  "Personas",
  "Journey maps",
  "Usability tasks"
]);

export function commandItemSupportsTextPreview(cmd: CommandItem): boolean {
  if (!TEXT_PREVIEW_SECTIONS.has(cmd.section)) {
    return false;
  }
  if (cmd.section === "Sessions" && cmd.paletteSessionPreview) {
    return true;
  }
  return Boolean(cmd.sourcePreviewText?.trim());
}

/** API payload from GET .../command-palette-index */
export type PaletteIndexPayload = {
  documents: { id: string; title: string; kind: string }[];
  chunks: {
    id: string;
    text: string;
    stableQuoteId: string | null;
    sequenceIndex: number | null;
    interviewId: string;
    speakerSummary: string | null;
    interview: { title: string | null };
  }[];
  highlights: {
    id: string;
    quoteText: string;
    interviewId: string | null;
    interview: { title: string | null } | null;
  }[];
  interviews: {
    id: string;
    title: string | null;
    status: string;
    summaryText: string | null;
    createdAt: string;
    scheduledAt: string | null;
    endedAt: string | null;
    transcriptPreview?: string | null;
    participants: {
      participant: { displayName: string | null; email: string | null };
    }[];
  }[];
  observations: { id: string; name: string; summary: string | null }[];
  recommendations: {
    id: string;
    title: string;
    description: string | null;
    status: string;
  }[];
  themes: { id: string; name: string }[];
  participants: {
    id: string;
    displayName: string | null;
    email: string | null;
  }[];
  roadmapItems: { id: string; title: string; status: string }[];
  researchPlans: { id: string; createdAt: string }[];
  personas: { id: string; name: string }[];
  journeySteps: { id: string; stage: string; userGoal: string | null }[];
  usabilityTasks: { id: string; name: string; scenario: string | null }[];
};

/** Section headers shown in the palette / entire-project search UI. */
export const PALETTE_SECTION_ORDER: string[] = [
  "Workspace",
  "Recent actions",
  "Documents",
  "Evidence",
  "Observations",
  "Recommendations",
  "Sessions",
  "Codebook tags",
  "Participants",
  "Research plans",
  "Personas",
  "Journey maps",
  "Usability tasks",
  "Create",
  "Workbench",
  "UI",
  "Navigation",
  "Entire project"
];

/**
 * When the query is empty, only these groups are listed (main project elements).
 * Evidence matches the project map: analysis chunks + interview highlights (not library documents).
 */
export const PALETTE_DEFAULT_EMPTY_SECTIONS = new Set([
  "Evidence",
  "Observations",
  "Recommendations"
]);

export const PALETTE_PER_GROUP_LIMIT = 6;

export function emptyIndexPayload(): PaletteIndexPayload {
  return {
    documents: [],
    chunks: [],
    highlights: [],
    interviews: [],
    observations: [],
    recommendations: [],
    themes: [],
    participants: [],
    roadmapItems: [],
    researchPlans: [],
    personas: [],
    journeySteps: [],
    usabilityTasks: []
  };
}

export function tokenizeQuery(q: string) {
  return q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function truncateText(s: string, max: number) {
  const t = s.trim().replace(/\s+/g, " ");
  if (t.length <= max) {
    return t;
  }
  return `${t.slice(0, Math.max(0, max - 1))}…`;
}

function formatSessionPreviewDateLine(iv: {
  createdAt: string;
  scheduledAt: string | null;
  endedAt: string | null;
}): string {
  const d = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  const parts: string[] = [`Created ${d(iv.createdAt)}`];
  if (iv.scheduledAt) {
    parts.push(`Scheduled ${d(iv.scheduledAt)}`);
  }
  if (iv.endedAt) {
    parts.push(`Ended ${d(iv.endedAt)}`);
  }
  return parts.join(" · ");
}

export function matchesTokens(
  label: string,
  keywords: string[] | undefined,
  tokens: string[],
  subtitle?: string
) {
  if (tokens.length === 0) {
    return true;
  }
  const hay = `${label} ${subtitle ?? ""} ${(keywords ?? []).join(" ")}`.toLowerCase();
  return tokens.every(t => hay.includes(t));
}

function formatPlanLabel(createdAt: string, indexFromNewest: number) {
  try {
    const d = new Date(createdAt);
    const dateStr = d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
    return `Research plan · ${dateStr}`;
  } catch {
    return `Research plan ${indexFromNewest + 1}`;
  }
}

export function buildIndexCommands(
  base: string,
  data: PaletteIndexPayload
): CommandItem[] {
  const out: CommandItem[] = [];

  for (const d of data.documents) {
    out.push({
      id: `doc-${d.id}`,
      section: "Documents",
      label: d.title.trim() || "Untitled document",
      subtitle: d.kind,
      sourcePreviewText: d.title.trim() || "Untitled document",
      href: `${base}/documents/${d.id}`,
      icon: FileText,
      keywords: [
        "document",
        "documents",
        "file",
        "library",
        "report",
        "markdown",
        d.kind.toLowerCase()
      ]
    });
  }

  for (const ch of data.chunks) {
    const sessionTitle = ch.interview.title?.trim() || "Session";
    const cleaned = cleanEvidenceSurfaceText(ch.text);
    const quoteLabel =
      cleaned.length > 0 ? cleaned : "Transcript segment";
    const speaker = ch.speakerSummary?.trim() ?? "";
    const idHints = [
      ch.stableQuoteId?.trim() ?? "",
      ch.sequenceIndex != null ? `segment ${ch.sequenceIndex}` : "",
      speaker
    ]
      .join(" ")
      .toLowerCase();
    out.push({
      id: `chunk-${ch.id}`,
      section: "Evidence",
      label: truncateText(quoteLabel, 80),
      sourcePreviewText: quoteLabel,
      subtitle: speaker
        ? `Chunk · ${speaker} · ${sessionTitle}`
        : `Chunk · ${sessionTitle}`,
      href: `${base}/processing/coding/chunks/${ch.id}`,
      icon: SquareStack,
      keywords: [
        "chunk",
        "chunks",
        "analysis",
        "catalog",
        "quote",
        "transcript",
        "segment",
        "evidence",
        "llmcode",
        "session",
        sessionTitle.toLowerCase(),
        quoteLabel.toLowerCase(),
        speaker.toLowerCase(),
        idHints
      ]
    });
  }

  for (const h of data.highlights) {
    const sessionTitle = h.interview?.title?.trim() || "Session";
    const cleaned = cleanEvidenceSurfaceText(h.quoteText);
    const label =
      cleaned.length > 0 ? cleaned : "Highlight";
    const interviewId = h.interviewId;
    const href =
      interviewId != null
        ? `${base}/interviews/${interviewId}#highlight-${h.id}`
        : `${base}/collecting/evidence/sessions`;
    out.push({
      id: `hl-${h.id}`,
      section: "Evidence",
      label: truncateText(label, 80),
      sourcePreviewText: label,
      subtitle: `Interview highlight · ${sessionTitle}`,
      href,
      icon: Quote,
      keywords: [
        "highlight",
        "quote",
        "interview",
        "session",
        "transcript",
        "evidence",
        sessionTitle.toLowerCase(),
        label.toLowerCase()
      ]
    });
  }

  for (const o of data.observations) {
    const summaryFull = o.summary?.trim() ?? "";
    out.push({
      id: `obs-${o.id}`,
      section: "Observations",
      label: o.name.trim() || "Untitled observation",
      subtitle: summaryFull ? truncateText(summaryFull, 72) : undefined,
      paletteSubtitleSource: summaryFull || undefined,
      sourcePreviewText:
        summaryFull.length > 0
          ? `${o.name.trim() || "Untitled observation"} — ${summaryFull}`
          : o.name.trim() || "Untitled observation",
      href: `${base}/observations/${o.id}`,
      icon: Lightbulb,
      keywords: [
        "observation",
        "observations",
        "finding",
        ...(summaryFull ? [truncateText(summaryFull, 2000).toLowerCase()] : [])
      ]
    });
  }

  for (const rec of data.recommendations) {
    const descFull = rec.description?.trim() ?? "";
    const titleLine = rec.title.trim() || "Untitled recommendation";
    out.push({
      id: `rec-${rec.id}`,
      section: "Recommendations",
      label: titleLine,
      subtitle: rec.status,
      paletteSubtitleSource: descFull || undefined,
      sourcePreviewText:
        descFull.length > 0 ? `${titleLine} — ${descFull}` : titleLine,
      href: `${base}/outcomes/recommendations/${rec.id}`,
      icon: BadgeCheck,
      keywords: [
        "recommendation",
        "outcome",
        "next step",
        rec.status.toLowerCase(),
        ...(descFull ? [truncateText(descFull, 2000).toLowerCase()] : [])
      ]
    });
  }

  for (const iv of data.interviews) {
    const label = paletteInterviewDisplayLabel(iv);
    const names = participantNamesFromInterviewParticipants(
      iv.participants ?? []
    );
    const participantsLine =
      names.length > 0 ? names.join(", ") : "No participants linked";
    const transcriptRaw = (iv.transcriptPreview ?? "").trim();
    const transcriptCleaned = transcriptRaw
      ? cleanEvidenceSurfaceText(transcriptRaw)
      : "";
    const transcriptForSearch = transcriptCleaned || transcriptRaw;
    const dateLine = formatSessionPreviewDateLine(iv);
    const summaryFull = iv.summaryText?.trim() ?? "";
    const sourceParts = [
      summaryFull,
      dateLine,
      participantsLine,
      transcriptForSearch
    ].filter(Boolean);
    const sourcePreviewText =
      sourceParts.length > 0 ? sourceParts.join("\n") : label;

    const keywords: string[] = [
      "interview",
      "session",
      "recording",
      iv.status.toLowerCase()
    ];
    if (summaryFull) {
      keywords.push(truncateText(summaryFull, 400));
    }
    for (const row of iv.participants ?? []) {
      const p = row.participant;
      if (p.displayName?.trim()) {
        keywords.push(p.displayName.trim());
      }
      if (p.email?.trim()) {
        keywords.push(p.email.trim());
      }
    }
    if (transcriptForSearch) {
      keywords.push(truncateText(transcriptForSearch.toLowerCase(), 3000));
    }
    keywords.push(dateLine.toLowerCase());

    out.push({
      id: `iv-${iv.id}`,
      section: "Sessions",
      label,
      subtitle: iv.status,
      sourcePreviewText,
      paletteSessionPreview: {
        dateLine,
        participantsLine,
        transcript: transcriptForSearch
      },
      href: `${base}/interviews/${iv.id}`,
      icon: Database,
      keywords
    });
  }

  for (const t of data.themes) {
    out.push({
      id: `theme-${t.id}`,
      section: "Codebook tags",
      label: t.name,
      subtitle: "Codebook tag (taxonomy)",
      sourcePreviewText: t.name,
      href: `${base}/themes/${t.id}`,
      icon: Layers,
      keywords: [
        "codebook",
        "tag",
        "tags",
        "code",
        "codes",
        "label",
        "theme",
        "taxonomy",
        "cluster",
        "observation"
      ]
    });
  }

  for (const p of data.participants) {
    const label = p.displayName?.trim() || p.email?.trim() || "Unnamed participant";
    const subtitle =
      p.displayName && p.email ? p.email : undefined;
    out.push({
      id: `participant-${p.id}`,
      section: "Participants",
      label,
      subtitle,
      sourcePreviewText: [label, p.email?.trim()].filter(Boolean).join(" · "),
      href: `${base}/participants/${p.id}`,
      icon: User,
      keywords: ["participant", "person", (p.email ?? "").toLowerCase()]
    });
  }

  data.researchPlans.forEach((plan, i) => {
    const planLabel = formatPlanLabel(plan.createdAt, i);
    out.push({
      id: `plan-${plan.id}`,
      section: "Research plans",
      label: planLabel,
      sourcePreviewText: planLabel,
      href: `${base}/deliverables/plans/${plan.id}`,
      icon: ClipboardList,
      keywords: ["plan", "plans", "research", "deliverable", "discover"]
    });
  });

  for (const persona of data.personas) {
    out.push({
      id: `persona-${persona.id}`,
      section: "Personas",
      label: persona.name,
      subtitle: "Outcomes · Personas",
      sourcePreviewText: persona.name,
      href: `${base}/deliverables/personas/${persona.id}`,
      icon: UserCircle,
      keywords: ["persona", "deliverable", "library"]
    });
  }

  for (const step of data.journeySteps) {
    const goalFull = step.userGoal?.trim() ?? "";
    out.push({
      id: `journey-${step.id}`,
      section: "Journey maps",
      label: step.stage,
      subtitle: goalFull ? truncateText(goalFull, 60) : "Journey map step",
      paletteSubtitleSource: goalFull || undefined,
      sourcePreviewText:
        goalFull.length > 0 ? `${step.stage} · ${goalFull}` : step.stage,
      href: `${base}/deliverables/journey/${step.id}`,
      icon: Route,
      keywords: ["journey", "map", "step", "deliverable"]
    });
  }

  for (const task of data.usabilityTasks) {
    const scenarioFull = task.scenario?.trim() ?? "";
    out.push({
      id: `usability-${task.id}`,
      section: "Usability tasks",
      label: task.name,
      subtitle: scenarioFull
        ? truncateText(scenarioFull, 56)
        : "Usability task deliverable",
      paletteSubtitleSource: scenarioFull || undefined,
      sourcePreviewText:
        scenarioFull.length > 0
          ? `${task.name} · ${scenarioFull}`
          : task.name,
      href: `${base}/deliverables/usability/${task.id}`,
      icon: ListChecks,
      keywords: ["usability", "task", "library", "deliverable"]
    });
  }

  return out;
}

export function buildActionCommands(base: string): CommandItem[] {
  const items: CommandItem[] = [
    {
      id: "action-new-interview",
      section: "Create",
      label: "New interview session",
      subtitle: "Start a new session for this project",
      href: `${base}/interviews/new`,
      icon: PlusCircle,
      keywords: ["session", "recording", "transcript", "add", "create"]
    },
    {
      id: "action-chat",
      section: "Create",
      label: "Open project chat",
      subtitle: "Ask questions with retrieval",
      href: `${base}/chat`,
      icon: MessageCircle,
      keywords: ["ai", "openviking", "ask", "question", "chat"]
    },
    {
      id: "action-workbench-classic",
      section: "Workbench",
      label: "Classic synthesis workbench",
      href: `${base}/synthesis`,
      icon: Sparkles,
      keywords: ["synthesis", "legacy", "flow", "workbench"]
    },
    {
      id: "action-workbench-pro",
      section: "Workbench",
      label: "Pro workbench (saved graph)",
      subtitle: "Resume last graph or default template",
      href: `${base}/workbench/pro`,
      icon: Workflow,
      keywords: ["graph", "nodes", "workflow", "pro", "workbench"]
    }
  ];

  for (const tid of WORKBENCH_TEMPLATE_IDS) {
    const tplLabel =
      WORKBENCH_TEMPLATE_LABELS[tid] ?? tid.replace(/-/g, " ");
    items.push({
      id: `action-workbench-tpl-${tid}`,
      section: "Workbench",
      label: `New Pro workbench · ${tplLabel}`,
      subtitle: `Load the “${tid}” template`,
      href: `${base}/workbench/pro?template=${encodeURIComponent(tid)}`,
      icon: Workflow,
      keywords: [
        "template",
        "graph",
        tid.replace(/-/g, " "),
        tplLabel.toLowerCase()
      ]
    });
  }

  return items;
}

/** Keywords from URL segments for substring / multi-token matching (palette only; static list). */
function pathSegmentKeywords(relativePath: string): string[] {
  if (!relativePath) {
    return [];
  }
  const out = new Set<string>();
  for (const seg of relativePath.split("/").filter(Boolean)) {
    const s = seg.toLowerCase();
    out.add(s);
    out.add(s.replace(/-/g, " "));
    for (const part of s.split("-")) {
      if (part) {
        out.add(part);
      }
    }
  }
  return [...out];
}

function labelWords(label: string, subtitle: string): string[] {
  return `${label} ${subtitle}`
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Sidebar “places” for the current project. Shown in the palette only when the
 * user types (not in the default empty state). Matching uses the same token
 * rules as other rows (partial substring per token).
 */
const PROJECT_PLACE_SPECS: readonly {
  id: string;
  path: string;
  label: string;
  subtitle: string;
  extraKeywords?: readonly string[];
}[] = [
  {
    id: "place-overview",
    path: "",
    label: "Overview",
    subtitle: "Project home",
    extraKeywords: ["dashboard", "summary"]
  },
  {
    id: "place-collecting",
    path: "collecting",
    label: "Collecting",
    subtitle: "Planning, participants & evidence",
    extraKeywords: ["gather", "capture", "input"]
  },
  {
    id: "place-research-calendar",
    path: "collecting/planning/calendar",
    label: "Calendar",
    subtitle: "Planning · Calendar",
    extraKeywords: ["calendar", "schedule", "planning"]
  },
  {
    id: "place-research-plan",
    path: "collecting/planning/research-plan",
    label: "Research Plan",
    subtitle: "Planning",
    extraKeywords: ["plan", "discover", "methods"]
  },
  {
    id: "place-research-questions",
    path: "collecting/planning/research-questions",
    label: "Research Questions",
    subtitle: "Planning",
    extraKeywords: ["questions", "rq", "hypothesis"]
  },
  {
    id: "place-participants",
    path: "collecting/participants",
    label: "Participants",
    subtitle: "Collecting",
    extraKeywords: ["recruit", "panel", "users", "people"]
  },
  {
    id: "place-sessions",
    path: "collecting/evidence/sessions",
    label: "Sessions",
    subtitle: "Collecting · Evidence",
    extraKeywords: [
      "interviews",
      "interview",
      "recordings",
      "transcripts",
      "sessions",
      "evidence"
    ]
  },
  {
    id: "place-feedback",
    path: "collecting/evidence/feedback",
    label: "Feedback",
    subtitle: "Collecting · Evidence",
    extraKeywords: [
      "feedback",
      "verbatim",
      "comments",
      "tickets",
      "nps",
      "csat",
      "evidence",
      "qualitative"
    ]
  },
  {
    id: "place-surveys",
    path: "collecting/evidence/surveys",
    label: "Surveys",
    subtitle: "Collecting · Evidence",
    extraKeywords: ["survey", "csv", "responses", "evidence"]
  },
  {
    id: "place-quant",
    path: "collecting/evidence/quant",
    label: "Quant",
    subtitle: "Collecting · Evidence",
    extraKeywords: ["quantitative", "metrics", "numbers", "analytics", "evidence"]
  },
  {
    id: "place-chunk-catalog",
    path: "processing/coding/chunks",
    label: "Chunk catalog",
    subtitle: "Collecting · Evidence · Transcript segments",
    extraKeywords: [
      "chunks",
      "chunk",
      "catalog",
      "library",
      "segments",
      "quotes",
      "evidence",
      "collecting",
      "analysis"
    ]
  },
  {
    id: "place-card-sorting",
    path: "collecting/evidence/card-sorting",
    label: "Card Sorting",
    subtitle: "Collecting · Evidence",
    extraKeywords: ["cards", "sorting", "ia", "evidence"]
  },
  {
    id: "place-priority-matrix",
    path: "collecting/evidence/priority-matrix",
    label: "Priority Matrix",
    subtitle: "Collecting · Evidence",
    extraKeywords: ["priority", "matrix", "2x2", "evidence"]
  },
  {
    id: "place-processing",
    path: "processing",
    label: "Processing",
    subtitle: "Codebook, chat & workbench",
    extraKeywords: ["analyze", "coding", "pipeline"]
  },
  {
    id: "place-codebook",
    path: "processing/codebook",
    label: "Codebook",
    subtitle: "Processing",
    extraKeywords: ["codes", "labels", "taxonomy", "coding"]
  },
  {
    id: "place-code-groups",
    path: "processing/code-groups",
    label: "Code groups",
    subtitle: "Processing",
    extraKeywords: ["groups", "clusters", "codes"]
  },
  {
    id: "place-chat",
    path: "chat",
    label: "Chat",
    subtitle: "Processing · Project chat",
    extraKeywords: ["ai", "ask", "retrieval", "openviking", "assistant"]
  },
  {
    id: "place-workbench",
    path: "synthesis",
    label: "Workbench",
    subtitle: "Processing · Classic synthesis",
    extraKeywords: ["synthesis", "flow", "legacy"]
  },
  {
    id: "place-workbench-pro",
    path: "synthesis/workbench-pro",
    label: "Pro Workbench",
    subtitle: "Processing · Graph workflow",
    extraKeywords: ["graph", "nodes", "workflow", "pro", "templates"]
  },
  {
    id: "place-outcomes",
    path: "outcomes",
    label: "Outcomes",
    subtitle: "Deliverables & synthesis output",
    extraKeywords: ["deliverables", "results", "outputs"]
  },
  {
    id: "place-outcomes-observations",
    path: "outcomes/observations",
    label: "Observations",
    subtitle: "Outcomes",
    extraKeywords: ["findings", "evidence", "themes"]
  },
  {
    id: "place-journeys",
    path: "outcomes/journeys",
    label: "User Journeys",
    subtitle: "Outcomes",
    extraKeywords: ["journey", "flows", "paths"]
  },
  {
    id: "place-personas",
    path: "outcomes/personas",
    label: "Personas",
    subtitle: "Outcomes",
    extraKeywords: ["persona", "archetypes", "users"]
  },
  {
    id: "place-journey-maps",
    path: "outcomes/journey-maps",
    label: "Journey Maps",
    subtitle: "Outcomes",
    extraKeywords: ["map", "touchpoints", "stages"]
  },
  {
    id: "place-outcomes-synthesis",
    path: "outcomes/synthesis",
    label: "Outcomes · Synthesis",
    subtitle: "Saved synthesis artefacts",
    extraKeywords: [
      "synthesis",
      "artefacts",
      "artifacts",
      "documents",
      "reports",
      "writeups",
      "outcomes"
    ]
  },
  {
    id: "place-ia-map",
    path: "outcomes/ia-map",
    label: "IA Map",
    subtitle: "Outcomes",
    extraKeywords: ["information", "architecture", "navigation", "sitemap"]
  },
  {
    id: "place-outcomes-recommendations",
    path: "outcomes/recommendations",
    label: "Recommendations",
    subtitle: "Outcomes",
    extraKeywords: ["next", "actions", "recs"]
  },
  {
    id: "place-reports",
    path: "reports",
    label: "Reports",
    subtitle: "Analytics & exports",
    extraKeywords: ["export", "charts", "metrics"]
  },
  {
    id: "place-project-map",
    path: "project-map",
    label: "Project Map",
    subtitle: "Structure & links",
    extraKeywords: ["map", "graph", "topology"]
  }
];

export function buildProjectNavigationCommands(base: string): CommandItem[] {
  return PROJECT_PLACE_SPECS.map(spec => {
    const href = spec.path ? `${base}/${spec.path}` : base;
    const pkw = pathSegmentKeywords(spec.path);
    const lkw = labelWords(spec.label, spec.subtitle);
    const extra = spec.extraKeywords ?? [];
    const keywords = [...new Set([...pkw, ...lkw, ...extra])];
    return {
      id: spec.id,
      section: "Navigation",
      label: spec.label,
      subtitle: spec.subtitle,
      href,
      icon: Compass,
      keywords
    };
  });
}

export function buildNavigationCommands(projectCtx: {
  spaceId: string;
  projectId: string;
} | null): CommandItem[] {
  if (projectCtx) {
    return [
      {
        id: "nav-all-projects",
        section: "Workspace",
        label: "All projects",
        subtitle: "Leave this project",
        href: "/",
        icon: Home,
        keywords: [
          "home",
          "projects",
          "spaces",
          "dashboard",
          "all",
          "workspace"
        ]
      }
    ];
  }
  return [
    {
      id: "nav-home",
      section: "Workspace",
      label: "Home",
      href: "/",
      icon: Home,
      keywords: ["projects", "all", "spaces", "home", "dashboard", "workspace"]
    }
  ];
}

export function comparePaletteSections(a: string, b: string): number {
  const ia = PALETTE_SECTION_ORDER.indexOf(a);
  const ib = PALETTE_SECTION_ORDER.indexOf(b);
  const ra = ia === -1 ? 999 : ia;
  const rb = ib === -1 ? 999 : ib;
  if (ra !== rb) {
    return ra - rb;
  }
  return a.localeCompare(b);
}

/**
 * Filter by query rules, sort sections, cap each section. When `tokens` is empty,
 * only sections in `defaultEmptySections` are considered (no token match).
 */
export function filterAndLimitPaletteCommands(
  commands: CommandItem[],
  tokens: string[],
  options: {
    limitPerGroup: number;
    defaultEmptySections: Set<string>;
  }
): {
  visible: CommandItem[];
  anyGroupTruncated: boolean;
  /** Match count per section before the per-group cap (for “View all N”). */
  sectionMatchTotals: Map<string, number>;
} {
  const { limitPerGroup, defaultEmptySections } = options;

  let filtered: CommandItem[];
  if (tokens.length === 0) {
    filtered = commands.filter(c => defaultEmptySections.has(c.section));
  } else {
    filtered = commands.filter(c =>
      matchesTokens(c.label, c.keywords, tokens, c.subtitle)
    );
  }

  const origIndex = new Map<string, number>();
  filtered.forEach((c, i) => {
    if (!origIndex.has(c.id)) {
      origIndex.set(c.id, i);
    }
  });

  filtered.sort((a, b) => {
    const s = comparePaletteSections(a.section, b.section);
    if (s !== 0) {
      return s;
    }
    return (origIndex.get(a.id) ?? 0) - (origIndex.get(b.id) ?? 0);
  });

  const sectionMatchTotals = new Map<string, number>();
  for (const c of filtered) {
    sectionMatchTotals.set(
      c.section,
      (sectionMatchTotals.get(c.section) ?? 0) + 1
    );
  }
  const anyGroupTruncated = [...sectionMatchTotals.values()].some(
    n => n > limitPerGroup
  );

  const perSection = new Map<string, number>();
  const visible: CommandItem[] = [];
  for (const c of filtered) {
    const n = perSection.get(c.section) ?? 0;
    if (n >= limitPerGroup) {
      continue;
    }
    perSection.set(c.section, n + 1);
    visible.push(c);
  }

  return { visible, anyGroupTruncated, sectionMatchTotals };
}

export type FilterPaletteUnlimitedOptions = {
  /** If set, only commands in this section (after text filter when `tokens` non-empty). */
  sectionFilter?: string | null;
};

export function filterPaletteCommandsUnlimited(
  commands: CommandItem[],
  tokens: string[],
  options?: FilterPaletteUnlimitedOptions
): CommandItem[] {
  const sectionFilter = options?.sectionFilter?.trim() ?? "";

  let pool = commands;
  if (sectionFilter) {
    pool = pool.filter(c => c.section === sectionFilter);
  }

  const filtered =
    tokens.length === 0
      ? [...pool]
      : pool.filter(c =>
          matchesTokens(c.label, c.keywords, tokens, c.subtitle)
        );

  const origIndex = new Map<string, number>();
  filtered.forEach((c, i) => {
    if (!origIndex.has(c.id)) {
      origIndex.set(c.id, i);
    }
  });

  filtered.sort((a, b) => {
    const s = comparePaletteSections(a.section, b.section);
    if (s !== 0) {
      return s;
    }
    return (origIndex.get(a.id) ?? 0) - (origIndex.get(b.id) ?? 0);
  });

  return filtered;
}

/** Deep link to entire-project search scoped to one palette section (and optional text query). */
export function buildPaletteSectionViewAllHref(
  searchPath: string,
  query: string,
  section: string
): string {
  const p = new URLSearchParams();
  if (query.trim()) {
    p.set("q", query.trim());
  }
  p.set("section", section);
  return `${searchPath}?${p.toString()}`;
}
