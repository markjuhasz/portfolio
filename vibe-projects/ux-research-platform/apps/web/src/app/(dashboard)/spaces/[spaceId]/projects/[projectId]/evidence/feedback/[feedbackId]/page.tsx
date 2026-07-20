import { notFound } from "next/navigation";
import { prisma } from "@web/lib/prisma";
import { FeedbackCaptureContextPanel } from "@web/components/feedback-capture-context-panel";
import { FeedbackSessionAtEditor } from "@web/components/evidence-schedule-datetime";
import { FeedbackSessionSourceTypeSelect } from "@web/components/feedback-session-source-type-select";
import type { TranscriptCodingFilterPayload } from "@web/lib/interview-transcript-code-filter";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";
import { FeedbackSessionShell } from "./feedback-session-shell";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; feedbackId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function buildFeedbackCodingFilter(
  chunks: Array<{
    assignments: Array<{ code: { id: string; label: string } }>;
  }>
): TranscriptCodingFilterPayload {
  const codeMeta = new Map<string, string>();
  for (const ch of chunks) {
    for (const a of ch.assignments) {
      codeMeta.set(a.code.id, a.code.label);
    }
  }
  const codes = [...codeMeta.entries()]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  return { codes, codeIdsBySegmentId: {} };
}

export default async function FeedbackSessionDetailPage({ params, searchParams }: PageParams) {
  const { spaceId, projectId, feedbackId } = await params;
  const search = await searchParams;
  const analyzeQueued = search?.analyze === "queued";
  const analyzeUnavailable = search?.analyze === "unavailable";
  const summaryQueued = search?.summary === "queued";
  const summaryUnavailable = search?.summary === "unavailable";
  const highlightsQueued = search?.highlights === "queued";
  const highlightsUnavailable = search?.highlights === "unavailable";

  const [project, row, highlights, analysisChunks, codebooks, codesForProject, feedbackSourceTypes] =
    await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.feedbackItem.findFirst({
      where: { id: feedbackId, projectId },
        select: {
        id: true,
        title: true,
        bodyText: true,
        summaryText: true,
        updatedAt: true,
        createdAt: true,
        sessionAt: true,
        feedbackSourceTypeId: true,
        captureContext: true
      }
    }),
    prisma.highlight.findMany({
      where: { feedbackItemId: feedbackId },
      orderBy: { createdAt: "desc" }
    }),
    prisma.analysisChunk.findMany({
      where: { feedbackItemId: feedbackId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        text: true,
        createdAt: true,
        startCharIndex: true,
        endCharIndex: true,
        assignments: {
          select: {
            confidence: true,
            code: { select: { id: true, label: true } }
          }
        }
      }
    }),
    prisma.codebook.findMany({
      where: { projectId },
      select: { id: true, name: true },
      orderBy: { updatedAt: "desc" }
    }),
    prisma.code.findMany({
      where: { projectId, deprecatedAt: null },
      select: { id: true, label: true, codebookId: true },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }]
    }),
    prisma.feedbackSourceType.findMany({
      where: { projectId, archivedAt: null },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
      select: { id: true, label: true }
    })
  ]);

  if (!project || !row) {
    notFound();
  }

  const base = `/spaces/${spaceId}/projects/${projectId}`;
  const listHref = `${base}/evidence/feedback`;
  const bodyClean = cleanEvidenceSurfaceText(row.bodyText);
  const draftDisplayLabel = row.title?.trim() || "Untitled feedback";

  const chunksForClient = analysisChunks.map(c => ({
    id: c.id,
    text: c.text,
    createdAt: c.createdAt,
    startCharIndex: c.startCharIndex,
    endCharIndex: c.endCharIndex,
    assignments: c.assignments.map(a => ({
      codeId: a.code.id,
      label: a.code.label,
      confidence: a.confidence
    }))
  }));

  const sessionCoding = {
    codebooks: codebooks.map(b => ({ id: b.id, name: b.name })),
    codes: codesForProject.map(co => ({
      id: co.id,
      label: co.label,
      codebookId: co.codebookId
    })),
    defaultCodebookId: codebooks[0]?.id ?? null
  };

  const transcriptCodingFilter = buildFeedbackCodingFilter(analysisChunks);

  const highlightsForClient = highlights.map(h => ({
    id: h.id,
    quoteText: h.quoteText,
    createdAt: h.createdAt
  }));

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
      </header>

      <FeedbackSessionAtEditor
        key={row.updatedAt.toISOString()}
        projectId={projectId}
        feedbackId={row.id}
        initialSessionAtIso={row.sessionAt?.toISOString() ?? null}
      />

      <div className="rounded-md border border-border/40 bg-card/30 px-3 py-3">
        <FeedbackSessionSourceTypeSelect
          key={`${row.id}-${row.feedbackSourceTypeId ?? "none"}-${row.updatedAt.toISOString()}`}
          projectId={projectId}
          feedbackId={row.id}
          listHref={listHref}
          sourceTypes={feedbackSourceTypes}
          initialTypeId={row.feedbackSourceTypeId}
        />
      </div>

      <FeedbackCaptureContextPanel
        key={`ctx-${row.id}-${row.updatedAt.toISOString()}`}
        projectId={projectId}
        feedbackId={row.id}
        initialCaptureContext={row.captureContext}
      />

      <FeedbackSessionShell
        feedbackItemId={row.id}
        spaceId={spaceId}
        projectId={projectId}
        initialTitle={row.title}
        draftDisplayLabel={draftDisplayLabel}
        initialSummaryText={row.summaryText}
        feedbackUpdatedAt={row.updatedAt.toISOString()}
        bodyText={bodyClean}
        highlights={highlightsForClient}
        summaryQueued={summaryQueued}
        summaryUnavailable={summaryUnavailable}
        analyzeQueued={analyzeQueued}
        analyzeUnavailable={analyzeUnavailable}
        highlightsQueued={highlightsQueued}
        highlightsUnavailable={highlightsUnavailable}
        analysisChunks={chunksForClient}
        sessionCoding={sessionCoding}
        transcriptCodingFilter={transcriptCodingFilter}
      />
    </div>
  );
}
