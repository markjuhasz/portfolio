import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@web/lib/prisma";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function LibraryJourneyMapsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true }
  });
  if (!project) {
    notFound();
  }

  const steps = await prisma.journeyStep.findMany({
    where: { projectId },
    orderBy: { sortOrder: "asc" }
  });

  const projBase = `/spaces/${spaceId}/projects/${projectId}`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Journey maps
        </h1>
        <p className="text-sm text-muted-foreground">
          Journey steps saved to this project (detail pages use legacy /deliverables/journey/… URLs).
        </p>
      </header>

      <div className="rounded-md border border-border/40 bg-card/40">
        {steps.map(s => (
          <Link
            key={s.id}
            href={`${projBase}/deliverables/journey/${s.id}`}
            className="block border-b border-border/40 px-3 py-2 text-xs last:border-b-0 hover:bg-muted/60"
          >
            <div className="font-medium text-foreground">{s.stage}</div>
            {s.userGoal && (
              <div className="mt-1 line-clamp-2 text-muted-foreground">{s.userGoal}</div>
            )}
          </Link>
        ))}
        {steps.length === 0 && (
          <div className="px-3 py-4 text-xs text-muted-foreground">
            No journey steps yet. Save from synthesis or add steps from the Library when supported.
          </div>
        )}
      </div>
    </div>
  );
}
