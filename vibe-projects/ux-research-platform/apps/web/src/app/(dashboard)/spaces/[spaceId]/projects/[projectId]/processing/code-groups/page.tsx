import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { CodeGroupsManager } from "@web/components/code-groups-manager";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ProcessingCodeGroupsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true }
  });
  if (!project) {
    return null;
  }

  const base = `/spaces/${spaceId}/projects/${projectId}`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Code groups</h1>
        <p className="text-sm text-muted-foreground">
          Each group is a named theme; you attach real codebook codes to it. Sub-themes are more codes in your
          codebook (e.g. Price confusion) that you tick under a group like Pricing — not nested group entities.
        </p>
        <p className="text-xs text-muted-foreground">
          Codes are defined in{" "}
          <Link href={`${base}/processing/codebook`} className="text-sky-400 hover:underline">
            Codebook
          </Link>
          .
        </p>
      </header>

      <CodeGroupsManager projectId={projectId} />
    </div>
  );
}
