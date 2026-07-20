import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { CodebookManager } from "@web/components/codebook-manager";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ProcessingCodebookPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const [project, codebooks] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId }, select: { name: true } }),
    prisma.codebook.findMany({
      where: { projectId },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      include: {
        codes: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }] },
        sampleChunks: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          include: {
            codeLinks: {
              include: { code: { select: { id: true, label: true } } }
            }
          }
        }
      }
    })
  ]);

  if (!project) return null;
  const base = `/spaces/${spaceId}/projects/${projectId}`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Codebook</h1>
        <p className="text-sm text-muted-foreground">
          Manage reusable codebooks with code definitions and sample chunks used by llmcode. You can
          also seed samples from coded chunks via{" "}
          <Link href={`${base}/processing/coding/chunks`} className="text-sky-400 hover:underline">
            Chunk Library
          </Link>{" "}
          → open a chunk → &quot;Add to codebook samples&quot;.
        </p>
        <p className="text-xs text-muted-foreground">
          To bucket these codes under named themes (e.g. all pricing-related codes under Pricing), use{" "}
          <Link href={`${base}/processing/code-groups`} className="text-sky-400 hover:underline">
            Code groups
          </Link>
          .
        </p>
      </header>
      <CodebookManager
        projectId={projectId}
        initialCodebooks={codebooks as unknown as Record<string, unknown>[]}
      />
    </div>
  );
}
