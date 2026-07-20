import Link from "next/link";
import { notFound } from "next/navigation";

import { SynthesisDocumentEditor } from "@web/components/synthesis-document-editor";
import { displayOriginLabel } from "@web/lib/project-document-origin";
import { prisma } from "@web/lib/prisma";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; documentId: string }>;
};

export default async function OutcomesSynthesisDocumentPage({ params }: PageParams) {
  const { spaceId, projectId, documentId } = await params;

  const [project, doc] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.projectDocument.findUnique({
      where: { id: documentId },
      include: {
        createdBy: { select: { name: true, email: true } }
      }
    })
  ]);

  if (!project || !doc || doc.projectId !== projectId) {
    notFound();
  }

  const base = `/spaces/${spaceId}/projects/${projectId}`;
  const markdown = doc.contentMarkdown ?? "";
  const canEditCreatorLabel = doc.origin === "manual";

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            <span className="rounded-md bg-muted/60 px-2 py-0.5 text-foreground/90">
              {displayOriginLabel(doc.origin)}
            </span>
            {doc.createdBy?.name || doc.createdBy?.email ? (
              <>
                <span className="mx-2 text-muted-foreground">·</span>
                {doc.createdBy?.name?.trim() || doc.createdBy?.email}
              </>
            ) : doc.creatorLabel ? (
              <>
                <span className="mx-2 text-muted-foreground">·</span>
                {doc.creatorLabel}
              </>
            ) : null}
            <span className="mx-2 text-muted-foreground">·</span>
            Updated {doc.updatedAt.toISOString().slice(0, 16).replace("T", " ")}
          </p>
          <Link
            href={`${base}/outcomes/synthesis`}
            className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Back to list
          </Link>
        </div>
      </header>

      <SynthesisDocumentEditor
        documentId={doc.id}
        projectId={projectId}
        initialTitle={doc.title}
        initialMarkdown={markdown}
        initialCreatorLabel={doc.creatorLabel}
        canEditCreatorLabel={canEditCreatorLabel}
      />
    </div>
  );
}
