import { Suspense } from "react";
import { prisma } from "@web/lib/prisma";
import { ProWorkbenchDynamic } from "@web/components/workbench-pro/pro-workbench-dynamic";
import { computeLlmModelCatalog } from "@ai/llm-model-catalog";
import { isSafeLocalModeEnabled } from "@ai/safe-local-mode";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

/** Advanced node-based workbench (lives under /synthesis so Turbopack reliably registers the route). */
export default async function SynthesisWorkbenchProPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const safeLocalMode = isSafeLocalModeEnabled();
  const [
    project,
    interviews,
    roleProfiles,
    observations,
    documents,
    surveyInstances,
    codebooks,
    analysisChunks
  ] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.interview.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { id: true, title: true }
    }),
    prisma.synthesisRoleProfile.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true }
    }),
    prisma.observation.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: 150,
      select: { id: true, name: true, summary: true }
    }),
    prisma.projectDocument.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: { id: true, title: true, kind: true }
    }),
    prisma.surveyInstance.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: 150,
      select: { id: true, name: true, sourceFileName: true, responses: true }
    }),
    prisma.codebook.findMany({
      where: { projectId },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      include: {
        _count: { select: { codes: true, sampleChunks: true } }
      }
    }),
    prisma.analysisChunk.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        id: true,
        text: true,
        sequenceIndex: true,
        interviewId: true,
        feedbackItemId: true,
        interview: { select: { title: true } },
        feedbackItem: { select: { title: true } }
      }
    })
  ]);

  if (!project) {
    return null;
  }

  if (safeLocalMode) {
    return (
      <div className="flex flex-1 flex-col gap-4">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Workbench Pro
          </h1>
        </header>
        <div className="rounded-md border border-amber-600/35 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
          SAFE_LOCAL_MODE is enabled. Workbench Pro is disabled in this
          deployment to prevent third-party AI processing.
        </div>
      </div>
    );
  }

  const llmCatalog = await computeLlmModelCatalog();
  const modelCatalogHint = llmCatalog.degraded
    ? "Model list may be incomplete (discovery partially failed); built-in defaults are still included."
    : null;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Workbench Pro
          </h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Node-based synthesis canvas. Use the bottom toolbar (+ add node, fit, zoom,
          minimap, fullscreen), right-click the canvas, or Shift+N; wire evidence into
          the LLM engine, then into outputs.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="rounded-md border border-border/40 bg-card/40 p-6 text-sm text-muted-foreground">
            Loading workbench…
          </div>
        }
      >
        <div className="min-h-0 flex-1">
        <ProWorkbenchDynamic
          spaceId={spaceId}
          projectId={projectId}
          interviews={interviews}
          roleProfiles={roleProfiles}
          models={[...llmCatalog.models]}
          modelCatalogHint={modelCatalogHint}
          observations={observations}
          documents={documents}
          surveyInstances={surveyInstances.map(s => {
            const first =
              Array.isArray(s.responses) && s.responses.length > 0
                ? s.responses[0]
                : null;
            const columnKeys =
              first &&
              typeof first === "object" &&
              first !== null &&
              !Array.isArray(first)
                ? Object.keys(first as Record<string, unknown>).sort()
                : [];
            return {
              id: s.id,
              name: s.name,
              sourceFileName: s.sourceFileName,
              responseCount: Array.isArray(s.responses) ? s.responses.length : 0,
              columnKeys
            };
          })}
          codebooks={codebooks.map(cb => ({
            id: cb.id,
            name: cb.name,
            codeCount: cb._count.codes,
            sampleCount: cb._count.sampleChunks
          }))}
          analysisChunks={analysisChunks.map(c => ({
            id: c.id,
            textPreview:
              c.text.length > 140 ? `${c.text.slice(0, 140)}…` : c.text,
            interviewTitle: c.interview?.title ?? c.feedbackItem?.title ?? null,
            interviewId: c.interviewId,
            feedbackItemId: c.feedbackItemId,
            sequenceIndex: c.sequenceIndex
          }))}
        />
        </div>
      </Suspense>
    </div>
  );
}
