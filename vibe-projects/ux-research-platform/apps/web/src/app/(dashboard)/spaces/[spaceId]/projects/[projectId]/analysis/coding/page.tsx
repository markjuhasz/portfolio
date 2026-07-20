import Link from "next/link";
import { CodingCooccurrenceNetwork } from "@web/components/coding-cooccurrence-network";
import { CodingHeatmapTable } from "@web/components/coding-heatmap-table";
import { CodingMatrixPanel } from "@web/components/coding-matrix-panel";
import { loadCodingVizData } from "@web/lib/coding-viz-data";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function CodingVizPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const data = await loadCodingVizData(projectId);

  if (!data) {
    return null;
  }

  const { project, codes, interviews, matrix, maxVal, codeById } = data;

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
            href={`/spaces/${spaceId}/projects/${projectId}/reports/overview`}
            className="text-primary hover:underline"
          >
            Reports overview
          </Link>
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

      <CodingMatrixPanel projectId={projectId} interviews={interviews} codes={codes} />

      <section className="rounded-md border border-border/40 bg-card/30 px-4 py-6">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Code co-occurrence network
        </h2>
        <CodingCooccurrenceNetwork projectId={projectId} />
      </section>
    </div>
  );
}
