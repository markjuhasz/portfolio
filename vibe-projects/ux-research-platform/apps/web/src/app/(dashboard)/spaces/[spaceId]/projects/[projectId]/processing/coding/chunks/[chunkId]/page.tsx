import Link from "next/link";
import { notFound } from "next/navigation";

import { ChunkCodeAssignmentsPanel } from "@web/components/chunk-code-assignments-panel";
import { PromoteChunkToCodebookSample } from "@web/components/promote-chunk-to-codebook-sample";
import { ChunkEditForm } from "@web/components/chunk-edit-form";
import { ChunkSuggestionReview } from "@web/components/chunk-suggestion-review";
import { DeleteEntityButton } from "@web/components/delete-entity-button";
import { prisma } from "@web/lib/prisma";
import { cleanEvidenceSurfaceText } from "@web/lib/evidence-text";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; chunkId: string }>;
};

export default async function ProcessingCodingChunkDetailPage({ params }: PageParams) {
  const { spaceId, projectId, chunkId } = await params;

  const [project, chunk, projectCodes, codebooks] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.analysisChunk.findFirst({
      where: { id: chunkId, projectId },
      include: {
        interview: { select: { id: true, title: true } },
        assignments: {
          include: {
            code: { select: { id: true, label: true, description: true, codebookId: true } }
          },
          orderBy: { code: { label: "asc" } }
        }
      }
    }),
    prisma.code.findMany({
      where: { projectId, deprecatedAt: null },
      select: { id: true, label: true },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }]
    }),
    prisma.codebook.findMany({
      where: { projectId },
      select: { id: true, name: true },
      orderBy: [{ updatedAt: "desc" }]
    })
  ]);

  if (!project || !chunk) {
    notFound();
  }

  let segmentSpeakerLabel: string | null = null;
  if (!chunk.speakerSummary?.trim() && chunk.transcriptSegmentId) {
    const seg = await prisma.transcriptSegment.findUnique({
      where: { id: chunk.transcriptSegmentId },
      select: { speakerLabel: true }
    });
    segmentSpeakerLabel = seg?.speakerLabel ?? null;
  }

  const displaySpeaker =
    chunk.speakerSummary?.trim() || segmentSpeakerLabel?.trim() || null;

  const projBase = `/spaces/${spaceId}/projects/${projectId}`;
  const listHref = `${projBase}/processing/coding/chunks`;
  const codingHref = `${projBase}/processing/coding`;

  const assignmentRows = chunk.assignments.map((a) => ({
    codeId: a.codeId,
    label: a.code.label,
    confidence: a.confidence,
    source: a.source
  }));

  const assignableCodebookIds = new Set(
    chunk.assignments
      .map((a) => a.code.codebookId)
      .filter((id): id is string => typeof id === "string" && id.length > 0)
  );
  const eligibleCodebooks = codebooks.filter((cb) => assignableCodebookIds.has(cb.id));

  let promoteDisabledReason: string | null = null;
  if (chunk.assignments.length === 0) {
    promoteDisabledReason =
      "Add at least one code assignment to this chunk before promoting it as a codebook sample.";
  } else if (eligibleCodebooks.length === 0) {
    promoteDisabledReason =
      "Chunk codes are not attached to any codebook. Create or attach codes under Processing → Codebook, then assign them here.";
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Chunk
          </h1>
          {chunk.interview && (
            <Link
              href={`${projBase}/interviews/${chunk.interview.id}`}
              className="text-xs text-sky-400 hover:underline"
            >
              {chunk.interview.title ?? "Interview"}
            </Link>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {displaySpeaker && (
            <span className="mr-2 font-medium text-foreground/90">
              Speaker: {displaySpeaker}
            </span>
          )}
          {chunk.stableQuoteId && (
            <span className="mr-2 font-mono text-muted-foreground">{chunk.stableQuoteId}</span>
          )}
          {chunk.sequenceIndex != null && (
            <span className="mr-2">Sequence {chunk.sequenceIndex}</span>
          )}
          {chunk.transcriptSegmentId && (
            <span className="font-mono">segment {chunk.transcriptSegmentId.slice(0, 8)}…</span>
          )}
          {chunk.pipelineType && <span className="ml-2">pipeline {chunk.pipelineType}</span>}
          {chunk.method && <span className="ml-2">method {chunk.method}</span>}
        </p>
      </header>

      <ChunkCodeAssignmentsPanel
        projectId={projectId}
        chunkId={chunk.id}
        spaceId={spaceId}
        initialAssignments={assignmentRows}
        projectCodes={projectCodes}
        codebookOptions={codebooks}
      />

      <PromoteChunkToCodebookSample
        projectId={projectId}
        chunkId={chunk.id}
        eligibleCodebooks={eligibleCodebooks}
        disabledReason={promoteDisabledReason}
      />

      <ChunkSuggestionReview
        projectId={projectId}
        chunkId={chunk.id}
        quoteId={chunk.stableQuoteId ?? null}
        spaceId={spaceId}
      />

      <ChunkEditForm
        projectId={projectId}
        spaceId={spaceId}
        chunkId={chunk.id}
        initialText={cleanEvidenceSurfaceText(chunk.text)}
      />

      <div>
        <DeleteEntityButton
          action={`/api/v1/projects/${projectId}/chunks/${chunk.id}`}
          label="Delete this chunk"
          confirmMessage="Delete this chunk? Any code assignments for this chunk will also be removed."
          redirectTo={listHref}
        />
      </div>

      <Link href={listHref} className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to chunk catalog
      </Link>
    </div>
  );
}
