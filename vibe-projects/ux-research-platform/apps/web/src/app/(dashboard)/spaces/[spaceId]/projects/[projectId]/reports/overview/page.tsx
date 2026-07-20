import { CodingCooccurrenceNetwork } from "@web/components/coding-cooccurrence-network";
import { CodingMatrixPanel } from "@web/components/coding-matrix-panel";
import { loadCodingVizData } from "@web/lib/coding-viz-data";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ReportsOverviewPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const data = await loadCodingVizData(projectId);

  if (!data) {
    return null;
  }

  const { project, codes, interviews } = data;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Overview</h1>
        <p className="text-sm text-muted-foreground">
          Coding matrix, per-code usage, and co-occurrence views. Open{" "}
          <span className="text-foreground/90">Chunk × code heatmap</span> in the tab above for the
          full assignment grid.
        </p>
      </header>

      {codes.length === 0 ? (
        <div className="rounded-md border border-border/40 bg-card/40 px-4 py-8 text-sm text-muted-foreground">
          No codebook codes yet. Add codes under processing, then run llmcode to see usage here.
        </div>
      ) : null}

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
