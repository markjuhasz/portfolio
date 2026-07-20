import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { AddFeedbackMapButton } from "@web/components/project-map/project-outcome-modals";
import { FeedbackSourceTypesManagePanel } from "@web/components/feedback-source-types-manage-panel";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";
import { captureContextSummaryLines, parseFeedbackCaptureContext } from "@web/lib/feedback-capture-context";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams: Promise<{ source?: string }>;
};

export default async function ProjectFeedbackPage({ params, searchParams }: PageParams) {
  const { spaceId, projectId } = await params;
  const { source: sourceFilter } = await searchParams;

  const [project, sourceTypes, items] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.feedbackSourceType.findMany({
      where: { projectId, archivedAt: null },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
      select: { id: true, label: true }
    }),
    prisma.feedbackItem.findMany({
      where: {
        projectId,
        ...(sourceFilter
          ? { feedbackSourceTypeId: sourceFilter === "none" ? null : sourceFilter }
          : {})
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        bodyText: true,
        createdAt: true,
        feedbackSourceTypeId: true,
        feedbackSourceType: { select: { id: true, label: true } },
        captureContext: true
      }
    })
  ]);

  if (!project) {
    return null;
  }

  const base = `/spaces/${spaceId}/projects/${projectId}`;
  const listBase = `${base}/evidence/feedback`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Feedback</h1>
            <p className="text-sm text-muted-foreground">
              Qualitative feedback captured for this project (manual entry and imports).
            </p>
          </div>
          <AddFeedbackMapButton
            spaceId={spaceId}
            projectId={projectId}
            className="inline-flex w-auto min-w-[9rem] rounded border border-border/55 bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          />
        </div>
      </header>

      <FeedbackSourceTypesManagePanel projectId={projectId} />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">Filter:</span>
        <Link
          href={listBase}
          className={
            !sourceFilter
              ? "rounded-full bg-muted px-2.5 py-1 font-medium text-foreground"
              : "rounded-full px-2.5 py-1 text-muted-foreground hover:bg-muted/50"
          }
        >
          All
        </Link>
        <Link
          href={`${listBase}?source=none`}
          className={
            sourceFilter === "none"
              ? "rounded-full bg-muted px-2.5 py-1 font-medium text-foreground"
              : "rounded-full px-2.5 py-1 text-muted-foreground hover:bg-muted/50"
          }
        >
          Unspecified
        </Link>
        {sourceTypes.map(t => (
          <Link
            key={t.id}
            href={`${listBase}?source=${encodeURIComponent(t.id)}`}
            className={
              sourceFilter === t.id
                ? "rounded-full bg-muted px-2.5 py-1 font-medium text-foreground"
                : "rounded-full px-2.5 py-1 text-muted-foreground hover:bg-muted/50"
            }
          >
            {t.label}
          </Link>
        ))}
      </div>

      <div className="rounded-md border border-border/40 bg-card/40 text-xs">
        {items.map(row => {
          const body = cleanEvidenceSurfaceText(row.bodyText);
          const preview = body.slice(0, 280) + (body.length > 280 ? "…" : "");
          const href = `${base}/evidence/feedback/${row.id}`;
          const ctxLines = captureContextSummaryLines(parseFeedbackCaptureContext(row.captureContext));
          const ctxOne = ctxLines.slice(0, 2).join(" · ");
          return (
            <Link
              key={row.id}
              href={href}
              className="block border-b border-border/40 px-3 py-3 last:border-b-0 hover:bg-muted/50"
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="font-medium text-foreground">
                  {row.title?.trim() || "Untitled"}
                </div>
                {row.feedbackSourceType && (
                  <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-foreground/85">
                    {row.feedbackSourceType.label}
                  </span>
                )}
              </div>
              {ctxOne ? (
                <p className="mt-1 text-[11px] text-muted-foreground/90">{ctxOne}</p>
              ) : null}
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{preview}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {row.createdAt.toISOString().slice(0, 16)} · Open session detail
              </p>
            </Link>
          );
        })}
        {items.length === 0 && (
          <div className="px-3 py-6 text-muted-foreground">
            No feedback items match this filter.{" "}
            {sourceFilter ? (
              <Link href={listBase} className="underline underline-offset-2">
                Clear filter
              </Link>
            ) : (
              "Add feedback with the button above."
            )}
          </div>
        )}
      </div>
    </div>
  );
}
