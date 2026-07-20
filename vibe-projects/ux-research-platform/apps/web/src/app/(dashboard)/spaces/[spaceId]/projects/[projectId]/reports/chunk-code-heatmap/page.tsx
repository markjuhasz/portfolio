import Link from "next/link";
import { CodingHeatmapTable } from "@web/components/coding-heatmap-table";
import { loadCodingVizData } from "@web/lib/coding-viz-data";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ReportsChunkCodeHeatmapPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const data = await loadCodingVizData(projectId);

  if (!data) {
    return null;
  }

  const { project, codes, matrix, maxVal, codeById } = data;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Chunk × code heatmap
        </h1>
        <p className="text-sm text-muted-foreground">
          Only codes from a project codebook are shown (legacy orphan codes are hidden). Each cell
          shows assignment strength (darker = stronger). Run a workflow with{" "}
          <code className="text-foreground/90">process.llmcode</code> to populate data.
        </p>
        <div className="flex flex-wrap gap-3 text-xs">
          <Link
            href={`/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks`}
            className="text-primary hover:underline"
          >
            Chunk catalog
          </Link>
          <Link
            href={`/spaces/${spaceId}/projects/${projectId}/processing/code-groups`}
            className="text-primary hover:underline"
          >
            Code groups
          </Link>
        </div>
      </header>

      <CodingHeatmapTable
        spaceId={spaceId}
        projectId={projectId}
        codes={codes}
        matrix={matrix}
        maxVal={maxVal}
        codeById={codeById}
      />
    </div>
  );
}
