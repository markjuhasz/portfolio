import Link from "next/link";
import { notFound } from "next/navigation";

import {
  getProjectArtefactMeta,
  getUsabilityTasksForProject
} from "@web/lib/project-artefact-queries";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function UsabilityTasksListPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const project = await getProjectArtefactMeta(projectId);
  if (!project) {
    notFound();
  }

  const usabilityTasks = await getUsabilityTasksForProject(projectId);
  const projBase = `/spaces/${spaceId}/projects/${projectId}`;
  const detailBase = `${projBase}/deliverables`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Usability Tasks
        </h1>
        <p className="text-sm text-muted-foreground">
          Tasks saved from synthesis. Evidence quotes are linked on each task.
        </p>
      </header>

      <div className="rounded-md border border-border/40 bg-card/40">
        {usabilityTasks.map(t => (
          <Link
            key={t.id}
            href={`${detailBase}/usability/${t.id}`}
            className="block border-b border-border/40 px-3 py-2 text-xs last:border-b-0 hover:bg-muted/60"
          >
            <div className="font-medium text-foreground">{t.name}</div>
            {t.scenario && (
              <div className="mt-1 line-clamp-2 text-muted-foreground">{t.scenario}</div>
            )}
          </Link>
        ))}
        {usabilityTasks.length === 0 && (
          <div className="px-3 py-4 text-xs text-muted-foreground">None yet.</div>
        )}
      </div>
    </div>
  );
}
