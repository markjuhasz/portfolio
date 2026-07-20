import Link from "next/link";
import { prisma } from "@web/lib/prisma";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ProcessingCodingHubPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true }
  });
  if (!project) return null;

  const base = `/spaces/${spaceId}/projects/${projectId}`;

  const cards = [
    {
      href: `${base}/processing/codebook`,
      title: "Codebook",
      description: "Define and manage qualitative codes for this project."
    },
    {
      href: `${base}/processing/code-groups`,
      title: "Code groups",
      description: "Group codes for analysis and reporting."
    },
    {
      href: `${base}/processing/coding/chunks`,
      title: "Chunk Library",
      description: "Browse coded transcript segments across sessions."
    }
  ] as const;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Coding</h1>
        <p className="text-sm text-muted-foreground">
          Codebook, groups, and the chunk catalog for qualitative coding.
        </p>
      </header>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(c => (
          <li key={c.href}>
            <Link
              href={c.href}
              className="block rounded-md border border-border/40 bg-card/40 p-4 transition-colors hover:bg-muted/50"
            >
              <h2 className="text-sm font-semibold text-foreground">{c.title}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{c.description}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
