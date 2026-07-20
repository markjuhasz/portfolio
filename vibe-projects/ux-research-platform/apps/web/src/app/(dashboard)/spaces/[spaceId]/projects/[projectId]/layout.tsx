import type { ReactNode } from "react";
import { notFound } from "next/navigation";

import { isPrismaDbUnavailableError, prisma } from "@web/lib/prisma";

type Props = {
  children: ReactNode;
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ProjectLayout({ children, params }: Props) {
  const { projectId } = await params;

  let project: { id: string } | null;
  try {
    project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true }
    });
  } catch (e) {
    if (isPrismaDbUnavailableError(e)) {
      return (
        <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 p-8 text-center">
          <h1 className="text-lg font-semibold text-foreground">Database unavailable</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            The app could not reach the database (e.g. Neon paused, network, or missing{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-foreground">DATABASE_URL</code>
            ). Restore the connection and reload the page.
          </p>
        </div>
      );
    }
    throw e;
  }

  if (!project) {
    notFound();
  }

  return <>{children}</>;
}
