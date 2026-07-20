import Link from "next/link";
import { prisma } from "@web/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PageParams = {
  params: Promise<{ spaceId: string }>;
};

export default async function ProjectsPage({ params }: PageParams) {
  const { spaceId } = await params;

  // NOTE: For now, treat spaceId as organizationId.
  const projects = await prisma.project.findMany({
    where: { organizationId: spaceId },
    orderBy: { createdAt: "desc" }
  });

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Projects
        </h1>
        <p className="text-sm text-muted-foreground">
          Projects for this space, ordered by recent activity.
        </p>
      </header>
      <div className="divide-y divide-border/25 rounded-md border border-border/40 bg-card/40">
        {projects.map(project => (
          <Link
            key={project.id}
            href={`/spaces/${spaceId}/projects/${project.id}`}
            className="flex items-center justify-between px-4 py-3 hover:bg-muted/60"
          >
            <div>
              <div className="text-sm font-medium text-foreground">
                {project.name}
              </div>
              <div className="text-xs text-muted-foreground">
                {project.productArea ?? "Unspecified area"}
              </div>
            </div>
            <span className="text-xs text-muted-foreground">{project.status}</span>
          </Link>
        ))}
        {projects.length === 0 && (
          <div className="px-4 py-6 text-sm text-muted-foreground">
            No projects yet. Use the API to create a project, then refresh this
            page.
          </div>
        )}
      </div>
    </div>
  );
}

