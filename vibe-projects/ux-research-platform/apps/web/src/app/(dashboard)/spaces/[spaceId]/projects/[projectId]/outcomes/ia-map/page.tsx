import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@web/lib/prisma";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function OutcomesIaMapPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const [project, trees] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.iaTree.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      include: {
        nodes: {
          select: { id: true, parentId: true, label: true, sortOrder: true },
          orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }]
        }
      }
    })
  ]);

  if (!project) {
    notFound();
  }

  const base = `/spaces/${spaceId}/projects/${projectId}`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          IA Maps
        </h1>
        <p className="text-sm text-muted-foreground">
          Saved IA tree outputs from synthesis/workbench runs. TODO: add visual graph explorer and diff view between versions.
        </p>
      </header>

      {trees.length === 0 ? (
        <section className="rounded-md border border-border/40 bg-card/40 px-4 py-6 text-xs text-muted-foreground">
          No IA maps yet. Run a workflow with an <span className="font-mono text-foreground/90">output.iaTree</span> node and save the result.
        </section>
      ) : (
        <section className="space-y-3">
          {trees.map(tree => {
            const roots = tree.nodes.filter(node => node.parentId == null);
            const topLevelChildren = tree.nodes.filter(node =>
              roots.some(root => root.id === node.parentId)
            );
            return (
              <article
                key={tree.id}
                className="rounded-md border border-border/40 bg-card/40 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">{tree.title}</h2>
                    <p className="text-[11px] text-muted-foreground">
                      {tree.createdAt.toISOString().slice(0, 10)} · {tree.nodes.length} node
                      {tree.nodes.length === 1 ? "" : "s"}
                      {tree.sourceSynthesisJobId
                        ? ` · job ${tree.sourceSynthesisJobId.slice(0, 8)}…`
                        : ""}
                    </p>
                  </div>
                  {tree.sourceSynthesisJobId && (
                    <Link
                      href={`${base}/synthesis?jobId=${encodeURIComponent(tree.sourceSynthesisJobId)}`}
                      className="text-xs text-sky-400 hover:underline"
                    >
                      Open source run
                    </Link>
                  )}
                </div>

                <div className="mt-3 rounded border border-border/40 bg-background/50 p-2 text-xs">
                  <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Structure preview
                  </p>
                  {roots.length === 0 ? (
                    <p className="text-muted-foreground">No root nodes found.</p>
                  ) : (
                    <ul className="space-y-1">
                      {roots.map(root => (
                        <li key={root.id} className="text-foreground">
                          <span className="font-medium">{root.label}</span>
                          <ul className="mt-1 space-y-0.5 pl-4 text-muted-foreground">
                            {topLevelChildren
                              .filter(child => child.parentId === root.id)
                              .slice(0, 8)
                              .map(child => (
                                <li key={child.id}>- {child.label}</li>
                              ))}
                            {topLevelChildren.filter(child => child.parentId === root.id).length >
                              8 && (
                              <li className="text-muted-foreground">- ...more</li>
                            )}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
