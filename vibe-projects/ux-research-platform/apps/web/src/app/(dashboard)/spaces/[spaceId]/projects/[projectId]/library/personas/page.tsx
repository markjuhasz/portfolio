import Link from "next/link";
import { notFound } from "next/navigation";

import {
  getPersonasForProject,
  getProjectArtefactMeta
} from "@web/lib/project-artefact-queries";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function PersonasListPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const project = await getProjectArtefactMeta(projectId);
  if (!project) {
    notFound();
  }

  const personas = await getPersonasForProject(projectId);
  const projBase = `/spaces/${spaceId}/projects/${projectId}`;
  const detailBase = `${projBase}/deliverables`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Personas
          </h1>
          <p className="text-sm text-muted-foreground">
            From synthesis runs, Pro Workbench outputs, or created manually here.
            Evidence quotes are linked on each detail page.
          </p>
        </div>
        <Link
          href={`${projBase}/library/personas/new`}
          className="inline-flex w-fit shrink-0 rounded bg-primary-gradient px-3 py-1.5 text-xs font-medium text-primary-gradient-foreground"
        >
          New persona
        </Link>
      </header>

      <div className="rounded-md border border-border/40 bg-card/40">
        {personas.map(p => (
          <Link
            key={p.id}
            href={`${detailBase}/personas/${p.id}`}
            className="block border-b border-border/40 px-3 py-2 text-xs last:border-b-0 hover:bg-muted/60"
          >
            <div className="font-medium text-foreground">{p.name}</div>
            {p.demographics && (
              <div className="mt-1 line-clamp-2 text-muted-foreground">{p.demographics}</div>
            )}
          </Link>
        ))}
        {personas.length === 0 && (
          <div className="px-3 py-4 text-xs text-muted-foreground">None yet.</div>
        )}
      </div>
    </div>
  );
}
