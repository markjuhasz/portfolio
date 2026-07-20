import { SourceLink } from "@web/components/source-links";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";
import type { CodingVizCode, CodingVizMatrixRow } from "@web/lib/coding-viz-data";

type Props = {
  spaceId: string;
  projectId: string;
  codes: CodingVizCode[];
  matrix: CodingVizMatrixRow[];
  maxVal: number;
  codeById: Map<string, CodingVizCode>;
};

export function CodingHeatmapTable({
  spaceId,
  projectId,
  codes,
  matrix,
  maxVal,
  codeById
}: Props) {
  if (codes.length === 0 || matrix.length === 0) {
    return (
      <div className="rounded-md border border-border/40 bg-card/40 px-4 py-8 text-sm text-muted-foreground">
        No coding data yet. After a llmcode workflow completes, chunks and code assignments appear
        here.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-border/40 bg-background/40">
      <table className="min-w-full border-collapse text-[10px]">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 border border-border/40 bg-card px-2 py-1 text-left text-muted-foreground">
              Chunk
            </th>
            {codes.map(c => (
              <th
                key={c.id}
                className="max-w-[120px] border border-border/40 bg-card px-1 py-1 font-normal text-foreground/90"
                title={c.description ?? c.label}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map(({ chunk, cells }) => {
            const speaker = chunk.speakerSummary?.trim() || null;
            return (
              <tr key={chunk.id}>
                <td className="sticky left-0 z-10 max-w-[220px] border border-border/40 bg-card/90 px-2 py-1 align-top text-foreground/90">
                  <SourceLink
                    spaceId={spaceId}
                    projectId={projectId}
                    sourceRef={{ kind: "chunk", id: chunk.id }}
                    layout="block"
                    className="block w-full max-w-full"
                    title={cleanEvidenceSurfaceText(chunk.text)}
                  >
                    {cleanEvidenceSurfaceText(chunk.text).slice(0, 120)}
                    {cleanEvidenceSurfaceText(chunk.text).length > 120 ? "…" : ""}
                  </SourceLink>
                  {speaker && (
                    <div className="mt-0.5 text-[9px] text-muted-foreground">{speaker}</div>
                  )}
                  {chunk.interview && (
                    <SourceLink
                      spaceId={spaceId}
                      projectId={projectId}
                      sourceRef={{
                        kind: "interview",
                        id: chunk.interview.id,
                        label: chunk.interview.title ?? "Interview"
                      }}
                      className="mt-0.5 !inline-flex max-w-full text-[9px]"
                    >
                      {chunk.interview.title ?? "Interview"}
                    </SourceLink>
                  )}
                </td>
                {codes.map(code => {
                  const v = cells.get(code.id) ?? 0;
                  const intensity = Math.min(1, v / maxVal);
                  const bg =
                    v > 0 ? `rgba(16,185,129,${0.15 + intensity * 0.75})` : "transparent";
                  return (
                    <td
                      key={code.id}
                      className="border border-border/40 bg-background/50 px-0 py-0 text-center text-muted-foreground"
                      style={{ background: bg }}
                      title={
                        v > 0
                          ? `${codeById.get(code.id)?.label ?? "?"}: ${v.toFixed(2)}`
                          : ""
                      }
                    >
                      {v > 0 ? (v >= 1 ? "●" : "·") : ""}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
