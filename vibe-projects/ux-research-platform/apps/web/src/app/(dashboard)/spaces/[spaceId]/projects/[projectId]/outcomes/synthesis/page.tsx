import Link from "next/link";
import { notFound } from "next/navigation";

import { SynthesisNewDocumentButton } from "@web/components/synthesis-new-document-button";
import { formatRelativeTimeShort } from "@web/lib/format-relative-time";
import { displayOriginLabel } from "@web/lib/project-document-origin";
import { prisma } from "@web/lib/prisma";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function OutcomesSynthesisPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true }
  });

  if (!project) {
    notFound();
  }

  const documents = await prisma.projectDocument.findMany({
    where: { projectId },
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: {
      id: true,
      title: true,
      kind: true,
      origin: true,
      creatorLabel: true,
      createdAt: true,
      updatedAt: true,
      createdBy: { select: { name: true, email: true } }
    }
  });

  const base = `/spaces/${spaceId}/projects/${projectId}`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Executive synthesis
            </h1>
            <p className="text-sm text-muted-foreground">
              Memos from Pro and classic workbenches, plus your own drafts. Open a row to
              edit.
            </p>
          </div>
          <SynthesisNewDocumentButton projectId={projectId} spaceId={spaceId} />
        </div>
      </header>

      <section className="rounded-lg bg-card/40 p-1 ring-1 ring-border/25">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Documents
          </span>
          <Link
            href={`${base}/synthesis`}
            className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Classic workbench
          </Link>
        </div>
        <ul className="space-y-0.5 pb-2">
          {documents.map(doc => {
            const who =
              doc.createdBy?.name?.trim() ||
              doc.createdBy?.email?.trim() ||
              doc.creatorLabel?.trim() ||
              null;
            return (
              <li key={doc.id}>
                <Link
                  href={`${base}/outcomes/synthesis/${doc.id}`}
                  className="flex flex-col gap-0.5 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
                >
                  <span className="font-medium text-foreground">{doc.title}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {displayOriginLabel(doc.origin)}
                    {who ? ` · ${who}` : ""}
                    <span className="text-muted-foreground/80">
                      {" "}
                      · {formatRelativeTimeShort(doc.updatedAt)} · updated
                    </span>
                    <span className="text-muted-foreground/70">
                      {" "}
                      · created {doc.createdAt.toISOString().slice(0, 10)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {documents.length === 0 && (
          <div className="px-3 py-8 text-center text-sm text-muted-foreground">
            No synthesis documents yet. Create one or run a workbench (classic or Pro) to
            generate an executive memo.
          </div>
        )}
      </section>

      <section className="rounded-lg bg-card/40 ring-1 ring-border/25">
        <div className="border-b border-border/25 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Recent synthesis jobs
        </div>
        <RecentJobsList projectId={projectId} base={base} />
      </section>
    </div>
  );
}

async function RecentJobsList({
  projectId,
  base
}: {
  projectId: string;
  base: string;
}) {
  const jobs = await prisma.synthesisJob.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: {
      id: true,
      status: true,
      outputType: true,
      createdAt: true
    }
  });

  if (jobs.length === 0) {
    return (
      <div className="px-3 py-4 text-xs text-muted-foreground">No synthesis jobs yet.</div>
    );
  }

  return (
    <ul>
      {jobs.map(job => (
        <li key={job.id} className="border-b border-border/20 last:border-b-0">
          <Link
            href={`${base}/synthesis?jobId=${encodeURIComponent(job.id)}`}
            className="block px-3 py-2 text-xs text-foreground/90 transition-colors hover:bg-muted/50"
          >
            <div className="font-medium">Job {job.id.slice(0, 8)}…</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {job.outputType ?? "unknown"} · {job.status} ·{" "}
              {job.createdAt.toISOString().slice(0, 10)}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
