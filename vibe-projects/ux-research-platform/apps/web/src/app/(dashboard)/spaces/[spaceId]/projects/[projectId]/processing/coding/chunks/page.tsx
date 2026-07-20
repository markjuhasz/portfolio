import Link from "next/link";
import { Suspense } from "react";
import { prisma } from "@web/lib/prisma";
import { DeleteAllButton } from "@web/components/delete-all-button";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";
import { isPrismaSchemaOutOfSyncError } from "@web/lib/prisma";
import {
  ChunksCatalogToolbar,
  DeleteChunksForSessionButton
} from "./chunks-catalog-toolbar";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams: Promise<{ interviews?: string }>;
};

const PAGE_SIZE_ALL = 400;
const PAGE_SIZE_FILTERED = 8000;

async function resolveInterviewFilter(
  projectId: string,
  interviewsParam: string | undefined
): Promise<string[] | null> {
  if (!interviewsParam?.trim()) return null;
  const ids = [
    ...new Set(
      interviewsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ];
  if (ids.length === 0) return null;
  const valid = await prisma.interview.findMany({
    where: { projectId, id: { in: ids } },
    select: { id: true }
  });
  const set = new Set(valid.map((v) => v.id));
  const ordered = ids.filter((id) => set.has(id));
  return ordered.length > 0 ? ordered : null;
}

export default async function ProcessingCodingChunkCatalogPage({ params, searchParams }: PageParams) {
  const { spaceId, projectId } = await params;
  const sp = await searchParams;
  const filterInterviewIds = await resolveInterviewFilter(projectId, sp.interviews);
  const filtered = filterInterviewIds != null && filterInterviewIds.length > 0;

  const chunkWhere = {
    projectId,
    ...(filtered ? { interviewId: { in: filterInterviewIds } } : {})
  };

  const [
    project,
    totalAll,
    totalInView,
    interviewGroups,
    feedbackGroups,
    chunkRows,
    schemaOutOfSync
  ] = await (async () => {
      try {
        const res = await Promise.all([
          prisma.project.findUnique({
            where: { id: projectId },
            select: { id: true, name: true }
          }),
          prisma.analysisChunk.count({ where: { projectId } }),
          prisma.analysisChunk.count({ where: chunkWhere }),
          prisma.analysisChunk.groupBy({
            by: ["interviewId"],
            where: { projectId, interviewId: { not: null } },
            _count: { _all: true }
          }),
          prisma.analysisChunk.groupBy({
            by: ["feedbackItemId"],
            where: { projectId, feedbackItemId: { not: null } },
            _count: { _all: true }
          }),
          prisma.analysisChunk.findMany({
            where: chunkWhere,
            orderBy: [
              { interviewId: "asc" },
              { feedbackItemId: "asc" },
              { sequenceIndex: "asc" },
              { createdAt: "asc" }
            ],
            take: filtered ? PAGE_SIZE_FILTERED : PAGE_SIZE_ALL,
            select: {
              id: true,
              text: true,
              speakerSummary: true,
              interviewId: true,
              feedbackItemId: true,
              stableQuoteId: true,
              sequenceIndex: true,
              workflowNodeId: true,
              sourceSynthesisJobId: true,
              pipelineType: true
            }
          })
        ]);
        return [...res, false] as const;
      } catch (e) {
        if (!isPrismaSchemaOutOfSyncError(e)) throw e;
        // Degrade gracefully if DB hasn't applied the feedback-session migration yet.
        const res = await Promise.all([
          prisma.project.findUnique({
            where: { id: projectId },
            select: { id: true, name: true }
          }),
          prisma.analysisChunk.count({ where: { projectId } }),
          prisma.analysisChunk.count({ where: chunkWhere }),
          prisma.analysisChunk.groupBy({
            by: ["interviewId"],
            where: { projectId, interviewId: { not: null } },
            _count: { _all: true }
          }),
          Promise.resolve([] as { feedbackItemId: string | null; _count: { _all: number } }[]),
          prisma.analysisChunk.findMany({
            where: chunkWhere,
            orderBy: [
              { interviewId: "asc" },
              { sequenceIndex: "asc" },
              { createdAt: "asc" }
            ],
            take: filtered ? PAGE_SIZE_FILTERED : PAGE_SIZE_ALL,
            select: {
              id: true,
              text: true,
              speakerSummary: true,
              interviewId: true,
              feedbackItemId: true,
              stableQuoteId: true,
              sequenceIndex: true,
              workflowNodeId: true,
              sourceSynthesisJobId: true,
              pipelineType: true
            }
          })
        ]);
        return [...res, true] as const;
      }
    })();

  if (!project) {
    return null;
  }

  const projBase = `/spaces/${spaceId}/projects/${projectId}`;
  const chunksBase = `${projBase}/processing/coding/chunks`;
  const codingHref = `${projBase}/processing/coding`;

  const groupInterviewIds = interviewGroups
    .map(g => g.interviewId)
    .filter((id): id is string => id != null);
  const chunkInterviewIds = chunkRows
    .map(c => c.interviewId)
    .filter((id): id is string => id != null);
  const chunkFeedbackIds =
    schemaOutOfSync
      ? []
      : (chunkRows as Array<{ feedbackItemId?: string | null }>)
          .map(c => c.feedbackItemId ?? null)
          .filter((id): id is string => id != null);
  const groupFeedbackIds = feedbackGroups
    .map(g => g.feedbackItemId)
    .filter((id): id is string => id != null);

  const allInterviewIds = [...new Set([...groupInterviewIds, ...chunkInterviewIds])];
  const allFeedbackIds = [...new Set([...groupFeedbackIds, ...chunkFeedbackIds])];

  const [interviews, feedbackItems] = await Promise.all([
    prisma.interview.findMany({
      where: { projectId, id: { in: allInterviewIds } },
      select: { id: true, title: true }
    }),
    prisma.feedbackItem.findMany({
      where: { projectId, id: { in: allFeedbackIds } },
      select: { id: true, title: true }
    })
  ]);
  const interviewById = new Map(interviews.map(i => [i.id, i]));
  const feedbackById = new Map(feedbackItems.map(f => [f.id, f]));

  const sourcesForToolbar = interviewGroups
    .map(g => {
      const id = g.interviewId!;
      const iv = interviewById.get(id);
      const title = iv?.title?.trim() || `Session ${id.slice(0, 8)}…`;
      return {
        interviewId: id,
        title,
        chunkCount: g._count._all
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));

  const chunkIds = chunkRows.map((c) => c.id);
  const assignGroups =
    chunkIds.length === 0
      ? []
      : await prisma.chunkCodeAssignment.groupBy({
          by: ["chunkId"],
          where: { chunkId: { in: chunkIds } },
          _count: { _all: true }
        });
  const assignCountByChunk = new Map(assignGroups.map((g) => [g.chunkId, g._count._all]));

  type Row = (typeof chunkRows)[number] & {
    assignmentCount: number;
    interview: { id: string; title: string | null } | null;
    feedbackItem: { id: string; title: string | null } | null;
  };

  function sectionKeyForRow(ch: (typeof chunkRows)[number]): string {
    if (ch.interviewId) return `i:${ch.interviewId}`;
    if (ch.feedbackItemId) return `f:${ch.feedbackItemId}`;
    return "u:orphan";
  }

  function sectionTitle(key: string): string {
    if (key.startsWith("i:")) {
      const id = key.slice(2);
      return (
        interviewById.get(id)?.title?.trim() || `Session ${id.slice(0, 8)}…`
      );
    }
    if (key.startsWith("f:")) {
      const id = key.slice(2);
      return (
        feedbackById.get(id)?.title?.trim() || `Feedback ${id.slice(0, 8)}…`
      );
    }
    return "Unassigned chunks";
  }

  const enriched: Row[] = (chunkRows as any[]).map(ch => ({
    ...ch,
    assignmentCount: assignCountByChunk.get(ch.id) ?? 0,
    interview: ch.interviewId ? interviewById.get(ch.interviewId) ?? null : null,
    feedbackItem:
      schemaOutOfSync
        ? null
        : (ch.feedbackItemId ? feedbackById.get(ch.feedbackItemId) ?? null : null)
  }));

  const bySection = new Map<string, Row[]>();
  for (const ch of enriched) {
    const k = sectionKeyForRow(ch);
    const list = bySection.get(k) ?? [];
    list.push(ch);
    bySection.set(k, list);
  }

  const countBySectionKey = new Map<string, number>();
  for (const g of interviewGroups) {
    countBySectionKey.set(`i:${g.interviewId!}`, g._count._all);
  }
  for (const g of feedbackGroups) {
    countBySectionKey.set(`f:${g.feedbackItemId!}`, g._count._all);
  }

  const sectionOrderUnfiltered = [...bySection.keys()].sort((a, b) =>
    sectionTitle(a).localeCompare(sectionTitle(b), undefined, { sensitivity: "base" })
  );

  const sectionOrderFiltered =
    filtered && filterInterviewIds
      ? filterInterviewIds.map(id => `i:${id}`).filter(k => bySection.has(k))
      : sectionOrderUnfiltered;

  const sectionOrder = filtered ? sectionOrderFiltered : sectionOrderUnfiltered;

  const codingMatrixHref = `${projBase}/analysis/coding`;
  const codeGroupsHref = `${projBase}/processing/code-groups`;

  const truncated =
    !filtered && totalAll > PAGE_SIZE_ALL && totalInView >= PAGE_SIZE_ALL;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Chunk catalog
        </h1>
        <p className="text-sm text-muted-foreground">
          Text segments grouped by session (interview). {totalAll} chunk(s) in this project
          {filtered
            ? ` · showing ${totalInView} in ${filterInterviewIds!.length} selected session(s)`
            : truncated
              ? ` · showing first ${PAGE_SIZE_ALL} across all sessions`
              : ""}
          .
        </p>
        {schemaOutOfSync && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200/90">
            Your database schema is behind the app. The feedback-session coding fields (like{" "}
            <span className="font-mono">AnalysisChunk.feedbackItemId</span>) are missing, so feedback
            sections are temporarily hidden. Apply the latest Prisma migrations to restore full
            functionality.
          </div>
        )}
        <div className="flex flex-wrap gap-3 text-xs">
          <Link href={codingMatrixHref} className="text-sky-400 hover:underline">
            Chunk × code heatmap
          </Link>
          <Link href={codeGroupsHref} className="text-sky-400 hover:underline">
            Code groups
          </Link>
        </div>
        {totalAll > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <DeleteAllButton
              action={`/api/v1/projects/${projectId}/chunks/merge-duplicates`}
              label="Merge duplicates"
              confirmMessage="Merge duplicate chunk texts into one canonical chunk per unique text? This keeps assignments and links, rewires references, and removes duplicate links."
              successMessage="Duplicate chunks were merged and links deduplicated."
            />
            <DeleteAllButton
              action={`/api/v1/projects/${projectId}/chunks/delete-all`}
              label="Delete all chunks"
              confirmMessage="Delete all chunks for this project? This will also remove related code assignments. This cannot be undone."
              successMessage="All chunks for this project have been deleted."
            />
          </div>
        )}
      </header>

      <Suspense
        fallback={
          <div className="rounded-md border border-border/40 bg-background/40 px-3 py-2 text-[11px] text-muted-foreground">
            Loading session filters…
          </div>
        }
      >
        <ChunksCatalogToolbar projectId={projectId} sources={sourcesForToolbar} />
      </Suspense>

      {filtered && totalInView === 0 && (
        <p className="text-sm text-amber-200/80">
          No chunks match the selected session filter. Clear the filter or pick other sessions.
        </p>
      )}

      <div className="space-y-8">
        {sectionOrder.map(sectionKey => {
          const rows = bySection.get(sectionKey) ?? [];
          if (rows.length === 0) return null;
          const isInterview = sectionKey.startsWith("i:");
          const sessionId = sectionKey.slice(2);
          const title = sectionTitle(sectionKey);
          const wf = rows[0]?.workflowNodeId;
          const job = rows[0]?.sourceSynthesisJobId;
          const totalInDb = countBySectionKey.get(sectionKey) ?? rows.length;
          const chunkSummary =
            rows.length === totalInDb
              ? `${rows.length} chunk(s)`
              : `Showing ${rows.length} of ${totalInDb} chunk(s)`;
          const openSessionHref = isInterview
            ? `${projBase}/interviews/${sessionId}`
            : `${projBase}/evidence/feedback/${sessionId}`;
          return (
            <section key={sectionKey} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">{title}</h2>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span>{chunkSummary}</span>
                    <Link href={openSessionHref} className="text-sky-400 hover:underline">
                      {isInterview ? "Open session" : "Open feedback session"}
                    </Link>
                    {wf && (
                      <span className="font-mono text-muted-foreground" title="Workflow node id">
                        node {wf.slice(0, 10)}…
                      </span>
                    )}
                    {job && (
                      <span className="font-mono text-muted-foreground" title="Synthesis job id">
                        job {job.slice(0, 10)}…
                      </span>
                    )}
                  </div>
                </div>
                {isInterview && (
                  <DeleteChunksForSessionButton
                    projectId={projectId}
                    interviewId={sessionId}
                    title={title}
                    chunkCount={countBySectionKey.get(sectionKey) ?? rows.length}
                  />
                )}
              </div>
              <div className="rounded-md border border-border/40 bg-card/40 text-xs">
                {rows.map((ch) => {
                  const cleaned = cleanEvidenceSurfaceText(ch.text);
                  const preview =
                    cleaned.slice(0, 120) + (cleaned.length > 120 ? "…" : "");
                  const speaker = ch.speakerSummary?.trim() || null;
                  return (
                    <Link
                      key={ch.id}
                      href={`${chunksBase}/${ch.id}`}
                      className="block border-b border-border/40 px-3 py-2 last:border-b-0 hover:bg-muted/80"
                    >
                      <div className="font-medium text-foreground line-clamp-2">
                        {preview}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                        {speaker && (
                          <span className="text-muted-foreground" title="Speaker(s)">
                            {speaker}
                          </span>
                        )}
                        <span>{ch.assignmentCount} code assignment(s)</span>
                        {ch.stableQuoteId && (
                          <span className="font-mono">{ch.stableQuoteId}</span>
                        )}
                        {ch.sequenceIndex != null && (
                          <span className="font-mono">seq {ch.sequenceIndex}</span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {totalAll === 0 && (
        <section className="rounded-md border border-border/40 bg-card/40 px-3 py-6 text-muted-foreground">
          No chunks yet. Run a workflow with{" "}
          <span className="font-mono text-foreground/90">process.llmcode</span> or add chunks from a
          session transcript (Add chunk).
        </section>
      )}

      {truncated && (
        <p className="text-[11px] text-muted-foreground">
          List truncated at {PAGE_SIZE_ALL} rows. Filter by session to load more chunks per view,
          or open a session and use coding tools.
        </p>
      )}
    </div>
  );
}
