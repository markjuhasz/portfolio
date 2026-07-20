import type { ReactNode } from "react";
import { notFound } from "next/navigation";

import { prisma } from "@web/lib/prisma";

type Params = Promise<{ spaceId: string; projectId: string }>;

type PlaceholderAside = ReactNode | ((ctx: { base: string }) => ReactNode);

export async function renderProjectPlaceholder(
  params: Params,
  options: {
    title: string;
    breadcrumbLabel: string;
    /** Defaults to "Coming soon." */
    description?: string;
    aside?: PlaceholderAside;
  }
) {
  const { spaceId, projectId } = await params;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { name: true }
  });

  if (!project) {
    notFound();
  }

  const base = `/spaces/${spaceId}/projects/${projectId}`;
  const description = options.description ?? "Coming soon.";

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {options.title}
        </h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        {options.aside ? (
          <div className="pt-2 text-sm text-muted-foreground">
            {typeof options.aside === "function"
              ? options.aside({ base })
              : options.aside}
          </div>
        ) : null}
      </header>
    </div>
  );
}
