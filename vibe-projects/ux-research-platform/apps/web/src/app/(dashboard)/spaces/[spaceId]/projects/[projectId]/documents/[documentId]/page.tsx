import Link from "next/link";
import { notFound } from "next/navigation";

import { DocumentMarkdown } from "@web/components/document-markdown";
import { prisma } from "@web/lib/prisma";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; documentId: string }>;
};

function jsonPreview(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export default async function ProjectDocumentViewPage({ params }: PageParams) {
  const { spaceId, projectId, documentId } = await params;

  const [project, doc] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.projectDocument.findUnique({ where: { id: documentId } })
  ]);

  if (!project || !doc || doc.projectId !== projectId) {
    notFound();
  }

  const listHref = `/spaces/${spaceId}/projects/${projectId}/documents`;
  const hasMarkdown =
    typeof doc.contentMarkdown === "string" && doc.contentMarkdown.trim().length > 0;
  const hasJson = doc.contentJson != null;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {doc.title}
            </h1>
            <p className="text-xs text-muted-foreground">
              <span className="rounded border border-border/50 bg-background/60 px-1.5 py-0.5 text-[10px] text-foreground/90">
                {doc.kind}
              </span>
              <span className="mx-2 text-muted-foreground">·</span>
              {doc.status}
              <span className="mx-2 text-muted-foreground">·</span>
              {doc.createdAt.toISOString().slice(0, 19).replace("T", " ")}
              {doc.sourceSynthesisJobId ? (
                <>
                  <span className="mx-2 text-muted-foreground">·</span>
                  job {doc.sourceSynthesisJobId.slice(0, 8)}…
                </>
              ) : null}
            </p>
          </div>
        </div>
      </header>

      {!hasMarkdown && !hasJson && (
        <div className="rounded-md border border-border/40 bg-card/40 px-4 py-8 text-center text-sm text-muted-foreground">
          This document has no stored content yet.
        </div>
      )}

      {hasMarkdown && <DocumentMarkdown content={doc.contentMarkdown!} />}

      {hasJson && (
        <details
          className="rounded-md border border-border/40 bg-background/40"
          open={!hasMarkdown}
        >
          <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
            {hasMarkdown ? "Structured data (JSON)" : "Structured data"}
          </summary>
          <pre className="max-h-[min(70vh,560px)] overflow-auto border-t border-border/40 p-3 text-[11px] leading-relaxed text-foreground">
            {jsonPreview(doc.contentJson)}
          </pre>
        </details>
      )}

      <Link href={listHref} className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to documents
      </Link>
    </div>
  );
}
